"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { type Background, type JobKind, type Light, type Materials, ModelFile, type ModuleJob, type ModuleSummary, type OpenedWorkspace, type Quality, type SavedViews, TreeFile } from "@kinemate/schema";
import { type Cost, type Drawn, type FoundMaterials, lengthText, ModelPreview, type PreviewHandle, type PreviewState, ViewCube } from "@kinemate/viewer";
import { cn } from "cn";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { backdropOf } from "@/components/look/backdrop";
import { LOOK_WIDTH, LookPanel, LookTitle, useLookWidth } from "@/components/look/look-panel";
import { partCopies } from "@/components/look/part-copies";
import { useChoice } from "@/components/look/use-choice";
import { useFold } from "@/components/app-shell/app-shell";
import { BuilderChip } from "@/components/builder-chip";
import { useBuilder } from "@/components/builder-state";
import { RefreshCWIcon } from "@/components/icons/refresh-cw";
import { XIcon } from "@/components/icons/x";
import { Tag } from "@/components/tag";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogOverlay, DialogPortal, DialogTrigger } from "@/components/ui/dialog";
import { useDark } from "@/hooks/use-dark";
import { useKept } from "@/hooks/use-kept";
import { usePhone } from "@/hooks/use-phone";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { api } from "@/lib/api";
import { GLIDE } from "@/lib/glide";
import { lookHref, modelHref, moduleApi, moduleHref } from "@/lib/hrefs";
import { ProcessingCard, STEP_WORDS } from "@/components/workspace/processing-card";
import { isLive, revisionJob, useModuleJobs } from "@/components/workspace/use-module-jobs";
import { FastenerNote, useFasteners } from "./fasteners";
import { useHiddenParts } from "./use-hidden-parts";
import { PartsTree, partCount } from "./parts-tree";
import { SelectedPart } from "./selected-part";
import { CARD_TITLE, CARD_TITLE_ROW, STAGE_NOTE } from "./stage-card";
import { StageNav } from "./stage-nav";
import { DisplayMenu } from "./display-menu";
import { ViewsCard } from "./views-card";
import { PickHint, PlacementCard, type SavedPlacement, useFacePick, usePlacement } from "./placement-card";
import { menuOpen, StageTools, Tool, typing } from "./stage-tools";
import { useHistory } from "./use-history";
import { TREE_WIDTH, type TreeLook, useTreeLook } from "./tree-look";

/** A tree not read yet. */
const NO_NODES: TreeFile["nodes"] = [];
const NO_SIZES: ReadonlyMap<string, number> = new Map();
/** No saved views: a list, so the first save keeps the shape the file has. */
const NO_VIEWS: SavedViews = [];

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
  placement: savedPlacement,
  light: savedLight,
  quality: savedQuality,
  background: savedBackground,
  materials: savedMaterials,
  views: savedViews,
  part,
  view: page,
}: {
  workspace: Pick<OpenedWorkspace, "id" | "name">;
  module: Pick<ModuleSummary, "id" | "name">;
  revision: string | null;
  /** How the builder placed the machine, and the up axis guessed from the STEP file's design program. */
  placement: SavedPlacement;
  /** The light the builder chose, if any. */
  light?: Light;
  /** The quality the builder chose, if any. */
  quality?: Quality;
  /** The background the builder chose, if any. */
  background?: Background;
  /** The materials the builder chose, if any. */
  materials?: Materials;
  /** The views the builder saved, if any. */
  views?: SavedViews;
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
  const lookApi = moduleApi(workspaceId, moduleId, "look");
  const placement = usePlacement(moduleApi(workspaceId, moduleId, "placement"), savedPlacement, canEdit);
  const facePick = useFacePick(placement.change);
  const history = useHistory();
  const light = useChoice<Light>(lookApi, "light", savedLight, canEdit, history);
  const quality = useChoice<Quality>(lookApi, "quality", savedQuality, canEdit, history);
  const background = useChoice<Background>(lookApi, "background", savedBackground, canEdit, history);
  const materials = useChoice<Materials>(lookApi, "materials", savedMaterials, canEdit, history);
  const views = useChoice<SavedViews>(lookApi, "views", savedViews ?? NO_VIEWS, canEdit, history);
  /** The CAD colours of the machine and of the selected part, as the 3D view found them. */
  const [found, setFound] = useState<FoundMaterials>();
  /** Whether the round handles on the factory floor show: while the factory's settings do. */
  const [factoryHandles, setFactoryHandles] = useState(false);
  const lookChoices = [light, quality, background, materials];
  const lookStates = lookChoices.map((choice) => choice.state);
  /** Saving while any is on its way, and only tried while any differs from the file. */
  const lookState = lookStates.includes("saving") ? "saving" : lookStates.includes("trying") ? "trying" : "saved";
  const backdrop = backdropOf(background.chosen, dark);
  /** How the 3D view draws the picture now. */
  const [drawn, setDrawn] = useState<Drawn>();
  // Menus and stage cards are frosted while a quick 3D view is behind them: never over the plain picture, and no longer
  // once the view lowered its quality because turning was slow, as the blur is drawn again with every picture.
  const frost = drawn !== undefined && !drawn.plain && !drawn.lowered;
  useEffect(() => {
    if (!frost) return;
    document.documentElement.dataset.frost = "";
    return () => {
      delete document.documentElement.dataset.frost;
    };
  }, [frost]);
  const { selected, select } = useSelection(part);
  /** The revision the address asks for, if any: the Material button and the Look card's X stay on it. */
  const asked = useSearchParams().get("revision") ?? undefined;
  const revisionApi = (file: "tree" | "model" | "fasteners" | "model/model.glb" | "model/model-far.glb") => moduleApi(workspaceId, moduleId, `revisions/${revision}/${file}`);
  const fasteners = useFasteners(revisionApi("fasteners"), model?.madeAt);
  /** How big each part is, in mm, as the 3D view measured it. */
  const [sizes, setSizes] = useState<ReadonlyMap<string, number>>(NO_SIZES);
  const measured = useCallback((metres: ReadonlyMap<string, number>) => setSizes(new Map([...metres].map(([path, size]) => [path, size * 1000]))), []);
  const groups = useMemo(() => ({ fasteners: fasteners.paths, sizes }), [fasteners.paths, sizes]);
  /** The parts you hid, on this browser only, for this revision. */
  const hiding = useHiddenParts(`km-hidden:${workspaceId}/${moduleId}/${revision}`, tree?.nodes ?? NO_NODES, groups);
  useHideKeys(selected, hiding);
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
  const copies = useMemo(() => partCopies(tree?.nodes ?? NO_NODES), [tree]);
  // The model shows once the fasteners are known too, so they never vanish after it appears.
  const shown = model && preview === "ready" && fasteners.ready;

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
            floor={backdrop.floor}
            factory={backdrop.factory}
            factoryHandles={page === "look" && factoryHandles}
            onFactorySpace={(space) => background.change({ ...background.chosen, factory: { ...background.chosen.factory, space } })}
            placement={placement.placed}
            pickFace={facePick.picking?.kind}
            onFacePick={facePick.onPick}
            onFaceHover={facePick.onHover}
            light={light.chosen}
            quality={quality.chosen}
            materials={materials.chosen}
            onMaterials={setFound}
            onDrawn={setDrawn}
            covered={page === "model" && tree && !phone && !look.shut ? EDGE + look.width : 0}
            coveredRight={lookBeside ? EDGE + lookWidth : 0}
            grid={grid}
            selected={selected}
            hidden={hiding.hidden}
            onSizes={measured}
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
      {page === "model" && tree && revision && <TreePlace nodes={tree.nodes} revision={revision} phone={phone} look={look} change={changeLook} selected={selected} onSelect={select} hiding={hiding} />}
      {page === "model" && tree && revision && shown && selected !== null && (
        <SelectedPart
          nodes={tree.nodes}
          path={selected}
          revision={revision}
          materialHref={lookHref(workspaceId, moduleId, asked)}
          hidden={hiding.isHidden(selected)}
          only={hiding.only === selected}
          fastener={fasteners.factsOf(selected)}
          onMark={canEdit ? (fastener) => void fasteners.mark(selected, fastener) : undefined}
          onHide={() => hiding.toggle([selected])}
          onOnly={() => hiding.showOnly(hiding.only === selected ? null : selected)}
          onFit={() => view.current?.fitPart(selected)}
          onClear={() => select(null)}
        />
      )}
      {page === "look" && shown && <LookPlace phone={phone} width={lookWidth} onWidth={setLookWidth} light={light.chosen} onLight={light.change} background={background.chosen} onBackground={background.change} materials={materials.chosen} onMaterials={materials.change} found={found} selected={selected} copies={copies} onFactoryHandles={setFactoryHandles} quality={quality.chosen} onQuality={quality.change} drawn={drawn} grid={grid} onGrid={showGrid} state={lookState} closeHref={modelHref(workspaceId, moduleId, asked)} />}
      {page === "model" && shown && !facePick.picking && !(job && isLive(job)) && <FastenerNote fasteners={fasteners} hidden={hiding.fasteners} canEdit={canEdit} covered={selected !== null} onShow={hiding.showFasteners} onSelect={select} />}
      {page === "model" && tree && shown && hiding.only !== null && !facePick.picking && <OnlyNote name={tree.nodes.find((node) => node.path === hiding.only)?.name ?? hiding.only} onEnd={() => hiding.showOnly(null)} />}
      {shown && facePick.picking && <PickHint picking={facePick.picking} onStop={facePick.stop} />}
      {page === "look" && shown && lookState === "trying" && !canEdit && !facePick.picking && (
        <div role="status" className={cn(STAGE_NOTE, "whitespace-nowrap")}>
          Trying a look. Only the builder can save it.
          <Button
            variant="raised"
            size="sm"
            onClick={() => {
              for (const choice of lookChoices) choice.reset();
            }}
          >
            Reset
          </Button>
        </div>
      )}
      {shown && (
        <StageTools
          view={view}
          history={history}
          selected={selected}
          views={views.chosen}
          status={
            (square !== null || cost) && (
              <>
                {square !== null && <output aria-label="Floor grid">1 square = {lengthText(square)}</output>}
                {cost && (
                  <output aria-label="Frame rate">
                    {cost.fps === null ? "still" : `${cost.fps} fps`} · {cost.drawings.toLocaleString("en")} draws · {cost.triangles.toLocaleString("en")} triangles
                  </output>
                )}
              </>
            )
          }
        >
          <ViewsCard views={views.chosen} canEdit={canEdit} onChange={views.change} view={view} />
          <PlacementCard chosen={placement.chosen} placed={placement.placed} onChange={(change) => void placement.change(change)} onPick={facePick.start} view={view} />
          <DisplayMenu
            counter={cost !== undefined}
            onCounter={(on) => setCost(on ? null : undefined)}
            grid={grid}
            onGrid={showGrid}
            smaller={hiding.smaller}
            small={hiding.small}
            onSmaller={hiding.hideSmaller}
          />
        </StageTools>
      )}
      {shown && (
        <div className="pointer-events-none absolute bottom-3 left-3 max-md:bottom-16">
          <ViewCube view={view} dark={backdrop.dark} className="pointer-events-auto mb-2 ml-2" />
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
 * and the address follows it as `?part=`, so a copied link or a reload opens with the same part
 * selected, also after a link to the other page of this stage, which keeps the selection. The
 * address changes in place: no page is loaded and Back never steps through selections. Escape
 * selects nothing, unless a menu or dialog is open, which Escape closes first.
 */
function useSelection(start: string | undefined) {
  const [selected, select] = useState<string | null>(start ?? null);
  const address = useSearchParams();
  useEffect(() => {
    if ((address.get("part") ?? null) === selected) return;
    const next = new URL(window.location.href);
    if (selected === null) next.searchParams.delete("part");
    else next.searchParams.set("part", selected);
    window.history.replaceState(null, "", next);
  }, [address, selected]);
  useEffect(() => {
    if (selected === null) return;
    const clear = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !menuOpen()) select(null);
    };
    window.addEventListener("keydown", clear);
    return () => window.removeEventListener("keydown", clear);
  }, [selected, select]);
  return { selected, select };
}

/**
 * H hides the selected part, or shows it when it is hidden, and Shift+H shows every hidden part.
 * I shows only the selected part, or the rest again when it already shows alone or nothing is
 * selected. Not while you type in a text field, nor while a menu or dialog is open, which takes the keys.
 */
function useHideKeys(selected: string | null, hiding: Hiding) {
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || typing(event.target) || menuOpen()) return;
    const key = event.key.toLowerCase();
    if (key === "i" && !event.shiftKey) hiding.showOnly(selected === null || hiding.only === selected ? null : selected);
    else if (key !== "h") return;
    else if (event.shiftKey) hiding.showAll();
    else if (selected !== null) hiding.toggle([selected]);
  });
  useEffect(() => {
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
}

type Hiding = ReturnType<typeof useHiddenParts>;

/** The note at the top of the stage while one part or sub-assembly shows alone, with **Show the rest** to end it. */
function OnlyNote({ name, onEnd }: { name: string; onEnd: () => void }) {
  return (
    <div role="status" className={cn(STAGE_NOTE, "max-w-[calc(100%-1.5rem)]")}>
      <span className="truncate">
        Showing only <span className="font-medium">{name}</span>
      </span>
      <Tool label="Show the rest" keys={["I", "I"]} side="bottom" render={<Button variant="raised" size="sm" className="shrink-0" onClick={onEnd} />}>
        Show the rest
      </Tool>
    </div>
  );
}

/**
 * The parts tree: a card floating on the left of the stage, or a drawer on a phone. The card folds
 * down to its title, and you drag its right edge to make it wider. Both are remembered. While
 * parts are hidden, **Show all** in its title shows them again.
 */
function TreePlace({
  nodes,
  revision,
  phone,
  look,
  change,
  selected,
  onSelect,
  hiding,
}: {
  nodes: TreeFile["nodes"];
  revision: string;
  phone: boolean;
  look: TreeLook;
  change: (next: Partial<TreeLook>) => void;
  selected: string | null;
  onSelect: (path: string) => void;
  hiding: Hiding;
}) {
  const { folded, width: panelWidth } = useFold();
  const parts = useMemo(() => partCount(nodes).toLocaleString(), [nodes]);
  const { dragging, edge } = useResizeEdge({ label: "Resize the parts tree", width: look.width, least: TREE_WIDTH.least, most: TREE_WIDTH.most, onWidth: (width) => change({ width }), onReset: () => change({ width: TREE_WIDTH.start }) });
  const title = (
    <>
      <h2 className={CARD_TITLE}>Parts</h2>
      <Tag>{parts}</Tag>
    </>
  );
  const showAll = hiding.hidden.length > 0 && (
    <Tool label={`Show all (${hiding.count.toLocaleString("en")})`} keys={["⇧H", "Shift+H"]} side="bottom" render={<Button variant="link" size="sm" className="ml-auto" onClick={hiding.showAll} />}>
      Show all ({hiding.count.toLocaleString("en")})
    </Tool>
  );
  const tree = <PartsTree nodes={nodes} label={`Parts of ${revision}`} selected={selected} onSelect={onSelect} isHidden={hiding.isHidden} onHide={hiding.toggle} />;

  if (!phone) {
    return (
      // The open side panel lies over the stage, so the tree steps out from under it, and gets no wider than the stage that is left.
      <section
        aria-label="Parts tree"
        style={{ width: look.width, maxWidth: `calc(100% - ${2 * EDGE + (folded ? 0 : panelWidth)}px)`, transform: folded ? undefined : `translateX(${panelWidth}px)` }}
        className={cn("menu absolute top-15 left-3 flex max-h-[calc(100%-256px)] flex-col overflow-hidden transition-transform", GLIDE, dragging && "select-none")}
      >
        <div className={CARD_TITLE_ROW}>
          {title}
          {showAll}
          <Button variant="quiet" size="icon-sm" aria-label={look.shut ? "Show the parts" : "Fold the parts"} aria-expanded={!look.shut} className={showAll ? undefined : "ml-auto"} onClick={() => change({ shut: !look.shut })}>
            <ChevronDown className={cn("transition-transform", GLIDE, look.shut && "-rotate-90")} />
          </Button>
        </div>
        {/* One grid row that goes from all the room to none, so the card folds smoothly at any height. Folded, the rows are gone for readers too, once the fold ends. */}
        <div inert={look.shut} className={cn("grid min-h-0 flex-auto transition-[grid-template-rows]", GLIDE, look.shut ? "grid-rows-[0fr]" : "grid-rows-[1fr]")}>
          <div className={cn("flex min-h-0 flex-col overflow-hidden transition-[visibility] duration-300", look.shut && "invisible")}>
            {tree}
          </div>
        </div>
        <div {...edge} className="focus-ring absolute inset-y-3 right-0 w-2 cursor-col-resize touch-none" />
      </section>
    );
  }
  return (
    <StageDrawer
      label="Parts tree"
      trigger={<>Parts <Tag>{parts}</Tag></>}
      title={
        <>
          {title}
          {showAll}
        </>
      }
    >
      {tree}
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
      <section aria-label="Look" style={{ width, maxWidth: `calc(100% - ${2 * EDGE}px)` }} className={cn("menu absolute top-15 right-3 flex max-h-[calc(100%-7.25rem)] flex-col overflow-hidden p-0", dragging && "select-none")}>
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
