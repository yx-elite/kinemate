"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { type Background, type JobKind, type Light, ModelFile, type ModuleJob, type ModuleSummary, type OpenedWorkspace, type Quality, TreeFile } from "@kinemate/schema";
import { type Cost, type Drawn, lengthText, ModelPreview, type PreviewHandle, type PreviewState } from "@kinemate/viewer";
import { cn } from "cn";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { ChevronDown, Home } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { backdropOf } from "@/components/look/backdrop";
import { LOOK_WIDTH, LookPanel, LookTitle, useLookWidth } from "@/components/look/look-panel";
import { useChoice } from "@/components/look/use-choice";
import { useFold } from "@/components/app-shell/app-shell";
import { BuilderChip } from "@/components/builder-chip";
import { useBuilder } from "@/components/builder-state";
import { RefreshCWIcon } from "@/components/icons/refresh-cw";
import { XIcon } from "@/components/icons/x";
import { Tag } from "@/components/tag";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogOverlay, DialogPortal, DialogTrigger } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useDark } from "@/hooks/use-dark";
import { useKept } from "@/hooks/use-kept";
import { usePhone } from "@/hooks/use-phone";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { api } from "@/lib/api";
import { GLIDE } from "@/lib/glide";
import { moduleApi, moduleHref } from "@/lib/hrefs";
import { ProcessingCard, STEP_WORDS } from "@/components/workspace/processing-card";
import { isLive, revisionJob, useModuleJobs } from "@/components/workspace/use-module-jobs";
import { PartsTree, partCount } from "./parts-tree";
import { SelectedPart } from "./selected-part";
import { StageNav } from "./stage-nav";
import { DisplayMenu, type UpChoice } from "./display-menu";
import { TREE_WIDTH, type TreeLook, useTreeLook } from "./tree-look";

/** How far the floating cards sit from the stage's edge, in pixels: `left-3` and `top-3`. */
const EDGE = 12;

/**
 * The Model page and the Look page: one 3D stage for both, so going from one to the other never
 * loads the model again. `view` says which: "model" has the parts tree on the left, "look" has the
 * light and quality settings on the right.
 *
 * The 3D stage fills the whole shell, and the controls float on it. A bar floats
 * along the top, and the parts tree floats under it on the left, or opens as a drawer on a phone.
 * The model is framed in the free part beside the open tree. The side panel and menus lie over the
 * stage and never move it. The processing card floats at the bottom while a job runs. The 3D
 * preview fills the stage once processing has made its file. `revision` is the one on the stage,
 * or null before the first import.
 */
export function ModelStage({
  workspace,
  module,
  revision,
  up: savedUp,
  light: savedLight,
  quality: savedQuality,
  background: savedBackground,
  part,
  view: page,
}: {
  workspace: Pick<OpenedWorkspace, "id" | "name">;
  module: Pick<ModuleSummary, "id" | "name">;
  revision: string | null;
  /** The up axis the builder chose, if any, and the guess from the STEP file's design program. */
  up: UpChoice;
  /** The light the builder chose, if any. */
  light?: Light;
  /** The quality the builder chose, if any. */
  quality?: Quality;
  /** The background the builder chose, if any. */
  background?: Background;
  /** The path of the part the address names: it opens selected. */
  part?: string;
  view: "model" | "look";
}) {
  const { id: workspaceId } = workspace;
  const { id: moduleId } = module;
  const view = useRef<PreviewHandle>(null);
  const { canEdit } = useBuilder();
  const [tree, setTree] = useRevisionFile<TreeFile>(revision);
  const [model, setModel] = useRevisionFile<ModelFile>(revision);
  const [preview, setPreview] = useState<PreviewState>("loading");
  const dark = useDark();
  const phone = usePhone();
  const [look, changeLook] = useTreeLook();
  const [up, setUp] = useState(savedUp);
  const lookApi = moduleApi(workspaceId, moduleId, "look");
  const light = useChoice<Light>(lookApi, "light", savedLight, canEdit);
  const quality = useChoice<Quality>(lookApi, "quality", savedQuality, canEdit);
  const background = useChoice<Background>(lookApi, "background", savedBackground, canEdit);
  const lookStates = [light.state, quality.state, background.state];
  /** Saving while any is on its way, and only tried while any differs from the file. */
  const lookState = lookStates.includes("saving") ? "saving" : lookStates.includes("trying") ? "trying" : "saved";
  const backdrop = backdropOf(background.chosen, dark);
  /** How the 3D view draws the picture now. */
  const [drawn, setDrawn] = useState<Drawn>();
  const { selected, select } = useSelection(part);
  const lookBeside = page === "look" && !phone;
  const [lookWidth, setLookWidth] = useLookWidth();
  /** The frame-rate counter: undefined while it is off, null until the first count comes. */
  const [cost, setCost] = useState<Cost | null>();
  /** The floor grid is on until you hide it, on this browser. */
  const [gridKept, keepGrid] = useKept("km-floor-grid");
  const grid = gridKept !== "off";
  const showGrid = (on: boolean) => keepGrid(on ? "on" : "off");
  /** How wide the grid's smallest squares are that you can see, in metres. */
  const [square, setSquare] = useState<number | null>(null);
  const revisionApi = (file: "tree" | "model" | "model/model.glb" | "model/model-far.glb") => moduleApi(workspaceId, moduleId, `revisions/${revision}/${file}`);
  const modelSrc = (file: "model.glb" | "model-far.glb", made: string) => `/api/${revisionApi(`model/${file}`)}?made=${encodeURIComponent(made)}`;

  // After each read of the jobs, read the tree and the 3D model's facts while they are still
  // missing and nothing here is making them. That covers a job that ends between two reads, and a
  // teammate's screen, which never sees the builder's jobs.
  const { jobs, busy, start, cancel } = useModuleJobs(workspaceId, moduleId, async (list) => {
    const making = (kind: JobKind) => list.some((candidate) => candidate.revision === revision && candidate.kind === kind && isLive(candidate));
    if (revision && !tree && !making("scan")) setTree(revision, await api.get(revisionApi("tree"), TreeFile.nullable()));
    if (revision && !model && !making("process")) setModel(revision, await api.get(revisionApi("model"), ModelFile.nullable()));
  });
  const job = revision ? revisionJob(jobs, revision) : undefined;
  const parts = useMemo(() => (tree ? partCount(tree.nodes) : undefined), [tree]);
  const shown = model && preview === "ready";

  return (
    <div style={backdrop.style} className={cn(grid && shown ? "stage-floor" : "stage", "absolute inset-0 overflow-hidden max-md:top-band")}>
      {model && revision && (
        <motion.div className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: shown ? 1 : 0 }} transition={{ duration: 0.4, ease: "easeOut" }}>
          <ModelPreview
            src={modelSrc("model.glb", model.madeAt)}
            far={modelSrc("model-far.glb", model.madeAt)}
            triangles={model.counts.triangles}
            ref={view}
            label={`3D preview of ${revision}: drag to turn, right-drag to move, scroll or pinch to zoom`}
            dark={backdrop.dark}
            backdrop={backdrop.scene}
            up={up.chosen ?? up.guess}
            light={light.chosen}
            quality={quality.chosen}
            onDrawn={setDrawn}
            covered={page === "model" && tree && !phone && !look.shut ? EDGE + look.width : 0}
            coveredRight={lookBeside ? EDGE + lookWidth : 0}
            grid={grid}
            selected={selected}
            onPick={select}
            onSquare={setSquare}
            onState={setPreview}
            onCost={cost === undefined ? undefined : setCost}
            className="size-full touch-none"
          />
        </motion.div>
      )}
      {!shown && <Waiting>{waitingText({ revision, tree, model, preview, job, canEdit, busy, start, overview: moduleHref(workspaceId, moduleId) })}</Waiting>}
      <StageNav workspace={workspace} module={module} revision={revision} current={page}>
        <BuilderChip size="default" />
      </StageNav>
      {page === "model" && tree && revision && <TreePlace nodes={tree.nodes} revision={revision} phone={phone} look={look} change={changeLook} selected={selected} onSelect={select} />}
      {page === "model" && tree && revision && shown && selected !== null && <SelectedPart nodes={tree.nodes} path={selected} revision={revision} onClear={() => select(null)} />}
      {page === "look" && shown && <LookPlace phone={phone} width={lookWidth} onWidth={setLookWidth} light={light.chosen} onLight={light.change} background={background.chosen} onBackground={background.change} quality={quality.chosen} onQuality={quality.change} drawn={drawn} grid={grid} onGrid={showGrid} state={lookState} />}
      {page === "look" && shown && lookState === "trying" && !canEdit && (
        <div role="status" className="track absolute top-15 left-1/2 flex -translate-x-1/2 items-center gap-2 py-[3px] pr-[3px] pl-3 text-[13px] whitespace-nowrap text-muted-foreground max-md:top-3">
          Trying a look. Only the builder can save it.
          <Button
            variant="raised"
            size="sm"
            onClick={() => {
              light.reset();
              quality.reset();
              background.reset();
            }}
          >
            Reset
          </Button>
        </div>
      )}
      {shown && (
        <div style={lookBeside ? { right: 2 * EDGE + lookWidth } : undefined} className={cn("absolute right-3 bottom-3 flex flex-col gap-2 transition-[right]", GLIDE)}>
          <DisplayMenu
            path={lookApi}
            up={up}
            onUp={setUp}
            canSave={canEdit}
            counter={cost !== undefined}
            onCounter={(on) => setCost(on ? null : undefined)}
            grid={grid}
            onGrid={showGrid}
          />
          <Tooltip>
            <TooltipTrigger render={<Button variant="raised" size="icon-sm" aria-label="Reset view" className="size-9" onClick={() => view.current?.resetView()} />}>
              <Home />
            </TooltipTrigger>
            <TooltipContent side="left">Reset view</TooltipContent>
          </Tooltip>
        </div>
      )}
      {shown && (
        <div className="pointer-events-none absolute bottom-3 left-3 flex items-end gap-2 font-mono text-xs text-muted-foreground tabular-nums max-md:bottom-16">
          {square !== null && (
            <output aria-label="Floor grid" className="menu px-2.5 py-1.5">
              1 square = {lengthText(square)}
            </output>
          )}
          {cost && (
            <output aria-label="Frame rate" className="menu px-2.5 py-1.5">
              {cost.fps === null ? "still" : `${cost.fps} fps`} · {cost.drawings.toLocaleString("en")} draws · {cost.triangles.toLocaleString("en")} triangles
            </output>
          )}
        </div>
      )}
      <AnimatePresence>
        {job && isLive(job) && (
          <motion.div
            key={job.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="float absolute inset-x-3 bottom-3 md:left-1/2 md:w-96 md:-translate-x-1/2 max-md:bottom-16"
          >
            <ProcessingCard job={job} parts={parts} canCancel={canEdit} busy={busy} onCancel={() => cancel(job.id)} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** One file of the current revision: undefined until read, then the file, or null while it is missing. */
function useRevisionFile<T>(revision: string | null): [T | null | undefined, (revision: string, file: T | null) => void] {
  const [read, setRead] = useState<{ revision: string; file: T | null }>();
  return [read && read.revision === revision ? read.file : undefined, (of, file) => setRead({ revision: of, file })];
}

type WaitingInput = {
  revision: string | null;
  tree: TreeFile | null | undefined;
  model: ModelFile | null | undefined;
  preview: PreviewState;
  job: ModuleJob | undefined;
  canEdit: boolean;
  busy: boolean;
  start: (kind: JobKind, revision: string) => void;
  overview: string;
};

/** What the empty stage says, and the one thing you can do about it. */
function waitingText({ revision, tree, model, preview, job, canEdit, busy, start, overview }: WaitingInput): { title: string; detail: string; action?: ReactNode } {
  if (!revision) {
    return {
      title: "No STEP file yet",
      detail: "Import one on the Overview page. Its parts tree shows here within seconds.",
      action: (
        <Link href={overview} className={buttonVariants({ variant: "raised", size: "sm" })}>
          Go to Overview
        </Link>
      ),
    };
  }
  const button = (label: string, kind: JobKind) =>
    canEdit && (
      <ActionButton icon={RefreshCWIcon} variant="raised" size="sm" disabled={busy} onClick={() => start(kind, revision)}>
        {label}
      </ActionButton>
    );
  if (job?.state === "failed") {
    const title = job.kind === "scan" ? "Kinemate couldn't read the parts tree" : "Processing stopped";
    return { title, detail: job.error?.message ?? "", action: button("Try again", job.kind) };
  }
  if (tree === null && !job) {
    return canEdit
      ? { title: "3D model on its way", detail: `The parts tree of ${revision} hasn't been read yet.`, action: button("Read the parts tree", "scan") }
      : { title: "3D model on its way", detail: `The parts tree of ${revision} shows once the builder's Kinemate has read it.` };
  }
  if (model && preview === "failed") return { title: "Kinemate couldn't open the 3D model", detail: "This browser couldn't show it. Reload the page to try again." };
  if (model) return { title: "Opening the 3D model", detail: "" };
  if (job?.step) return { title: "3D model on its way", detail: STEP_WORDS[job.step] };
  if (job) return { title: "3D model on its way", detail: job.state === "waiting" ? "Waiting its turn" : "" };
  if (tree && model === null) {
    return canEdit
      ? { title: "No 3D model yet", detail: `${revision} hasn't been processed.`, action: button("Process", "process") }
      : { title: "No 3D model yet", detail: `It shows once the builder's Kinemate has processed ${revision}.` };
  }
  return { title: "3D model on its way", detail: "" };
}

function Waiting({ children: { title, detail, action } }: { children: { title: string; detail: string; action?: ReactNode } }) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center p-gutter">
      <div role="status" className="pointer-events-auto flex max-w-xs flex-col items-center gap-3 text-center">
        <div className="flex flex-col gap-1">
          <p className="font-heading text-base font-semibold tracking-tight">{title}</p>
          {detail && <p className="text-[13px] text-muted-foreground">{detail}</p>}
        </div>
        {action}
      </div>
    </div>
  );
}

/**
 * The selected part, and a way to select another or none. It starts as the part the address names,
 * and the address follows it as `?part=`, so a copied link opens with the same part selected. The
 * address changes in place: no page is loaded and Back never steps through selections. Escape
 * selects nothing, unless a menu or dialog is open, which Escape closes first.
 */
function useSelection(start: string | undefined) {
  const [selected, setSelected] = useState<string | null>(start ?? null);
  const select = useCallback((path: string | null) => {
    setSelected(path);
    const address = new URL(window.location.href);
    if (path === null) address.searchParams.delete("part");
    else address.searchParams.set("part", path);
    window.history.replaceState(null, "", address);
  }, []);
  useEffect(() => {
    if (selected === null) return;
    const clear = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector('[role="dialog"], [role="menu"]')) select(null);
    };
    window.addEventListener("keydown", clear);
    return () => window.removeEventListener("keydown", clear);
  }, [selected, select]);
  return { selected, select };
}

/**
 * The parts tree: a card floating on the left of the stage, or a drawer on a phone. The card folds
 * down to its title, and you drag its right edge to make it wider. Both are remembered.
 */
function TreePlace({
  nodes,
  revision,
  phone,
  look,
  change,
  selected,
  onSelect,
}: {
  nodes: TreeFile["nodes"];
  revision: string;
  phone: boolean;
  look: TreeLook;
  change: (next: Partial<TreeLook>) => void;
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const { folded, width: panelWidth } = useFold();
  const parts = useMemo(() => partCount(nodes).toLocaleString(), [nodes]);
  const { dragging, edge } = useResizeEdge({ label: "Resize the parts tree", width: look.width, least: TREE_WIDTH.least, most: TREE_WIDTH.most, onWidth: (width) => change({ width }), onReset: () => change({ width: TREE_WIDTH.start }) });
  const title = (
    <>
      <h2 className="text-sm font-semibold">Parts</h2>
      <Tag>{parts}</Tag>
    </>
  );

  if (!phone) {
    return (
      // The open side panel lies over the stage, so the tree steps out from under it, and gets no wider than the stage that is left.
      <section
        aria-label="Parts tree"
        style={{ width: look.width, maxWidth: `calc(100% - ${2 * EDGE + (folded ? 0 : panelWidth)}px)`, transform: folded ? undefined : `translateX(${panelWidth}px)` }}
        className={cn("menu absolute top-15 left-3 flex max-h-[calc(100%-4.5rem)] flex-col overflow-hidden transition-transform", GLIDE, dragging && "select-none")}
      >
        <div className="flex h-9 shrink-0 items-center gap-2 pr-1 pl-3">
          {title}
          <Button variant="quiet" size="icon-sm" aria-label={look.shut ? "Show the parts" : "Fold the parts"} aria-expanded={!look.shut} className="ml-auto" onClick={() => change({ shut: !look.shut })}>
            <ChevronDown className={cn("transition-transform", GLIDE, look.shut && "-rotate-90")} />
          </Button>
        </div>
        {/* One grid row that goes from all the room to none, so the card folds smoothly at any height. Folded, the rows are gone for readers too, once the fold ends. */}
        <div inert={look.shut} className={cn("grid min-h-0 flex-auto transition-[grid-template-rows]", GLIDE, look.shut ? "grid-rows-[0fr]" : "grid-rows-[1fr]")}>
          <div className={cn("flex min-h-0 flex-col overflow-hidden transition-[visibility] duration-300", look.shut && "invisible")}>
            <PartsTree nodes={nodes} label={`Parts of ${revision}`} selected={selected} onSelect={onSelect} />
          </div>
        </div>
        <div {...edge} className="focus-ring absolute inset-y-3 right-0 w-2 cursor-col-resize touch-none" />
      </section>
    );
  }
  return (
    <StageDrawer label="Parts tree" trigger={<>Parts <Tag>{parts}</Tag></>} title={title}>
      <PartsTree nodes={nodes} label={`Parts of ${revision}`} selected={selected} onSelect={onSelect} />
    </StageDrawer>
  );
}

/**
 * The light and quality settings: a card floating on the right of the stage, or a drawer on a
 * phone. Every tab has the same width. You drag the card's left edge to change it, and the browser
 * remembers it.
 */
function LookPlace({ phone, width, onWidth, ...panel }: { phone: boolean; width: number; onWidth: (width: number) => void } & Parameters<typeof LookPanel>[0]) {
  const { dragging, edge } = useResizeEdge({ label: "Resize the look settings", side: "left", width, least: LOOK_WIDTH.least, most: LOOK_WIDTH.most, onWidth, onReset: () => onWidth(LOOK_WIDTH.start) });
  if (!phone) {
    return (
      <section aria-label="Look" style={{ width, maxWidth: `calc(100% - ${2 * EDGE}px)` }} className={cn("menu absolute top-15 right-3 flex max-h-[calc(100%-4.5rem)] flex-col overflow-hidden p-0", dragging && "select-none")}>
        <LookPanel {...panel} />
        <div {...edge} className="focus-ring absolute inset-y-3 left-0 w-2 cursor-col-resize touch-none" />
      </section>
    );
  }
  return (
    <StageDrawer label="Look" trigger="Look" title={<LookTitle state={panel.state} />}>
      <LookPanel {...panel} titled={false} />
    </StageDrawer>
  );
}

/**
 * A drawer over the stage on a phone, opened by a button at the bottom left. A dialog, so Escape
 * closes it and focus stays inside while it is open.
 */
function StageDrawer({ label, trigger, title, children }: { label: string; trigger: ReactNode; title?: ReactNode; children: ReactNode }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="raised" size="sm" className="absolute bottom-3 left-3" />}>{trigger}</DialogTrigger>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Popup
          aria-label={label}
          className="float fixed inset-x-2 bottom-2 z-50 flex max-h-[75dvh] flex-col overflow-hidden outline-none transition-transform duration-300 ease-out data-ending-style:translate-y-full data-starting-style:translate-y-full"
        >
          <div className="flex items-center pr-2.5">
            <div className="flex h-band min-w-0 flex-1 items-center gap-2 px-4">{title}</div>
            <DialogClose render={<Button variant="quiet" size="icon-sm" aria-label={`Close ${label.toLowerCase()}`} />}>
              <XIcon size={16} />
            </DialogClose>
          </div>
          {children}
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}
