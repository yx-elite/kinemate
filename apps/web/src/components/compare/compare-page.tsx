"use client";

import type { ModuleSummary, MotionFile, OpenedWorkspace, Placement, UpdateAnswers, UpdateQuestion } from "@kinemate/schema";
import { type Compared, type CompareHandle, type CompareMode, type ComparePin, ComparePreview, type CompareTag, type PreviewState, ViewCube } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Columns2, Fullscreen, Layers, Link2, LoaderCircle, MonitorX, Scan, SeparatorVertical } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, type RefObject, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useFold } from "@/components/app-shell/app-shell";
import { useIconHover } from "@/components/animated-icon";
import { BuilderChip } from "@/components/builder-chip";
import { useBuilder } from "@/components/builder-state";
import { ErrorNote } from "@/components/error-note";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { Readouts } from "@/components/model/readouts";
import { Tool } from "@/components/model/stage-tools";
import { useSavedChoices } from "@/components/saved-choices";
import { Segmented } from "@/components/segmented";
import { still } from "@/components/still-icon";
import { Button, buttonVariants } from "@/components/ui/button";
import { useVersions } from "@/components/workspace/saved-versions";
import { useBox } from "@/hooks/use-box";
import { useDark } from "@/hooks/use-dark";
import { useKeptWidth, type WidthRange } from "@/hooks/use-kept-width";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { useStageMarks } from "@/hooks/use-stage-marks";
import { modelHref, moduleApi, moduleHref, motionHref } from "@/lib/hrefs";
import { menuOpen, typing, useShortcut } from "@/lib/shortcuts";
import { ChangeCard } from "./change-card";
import { ChangesPanel, type ListProps } from "./changes-panel";
import { ChangesTable } from "./changes-table";
import { type Answer, answerOf, becameText, itemAt, itemsOf, type Item } from "./compare-words";
import type { Asked } from "./question-answers";
import { SliderLine } from "./slider-line";
import { UpdateDialog } from "./update-dialog";
import { usePreview } from "./use-preview";

/** One of the two STEP files: its number, its name, and when its 3D model was made, so a remade one is loaded again. */
export type ComparedFile = { id: string; fileName: string; madeAt: string };

/** How wide the changes and the card beside the 3D view are, and how high the table under it. */
const PANEL: WidthRange = { least: 272, start: 328, most: 480 };
const CARD: WidthRange = { least: 272, start: 312, most: 480 };
const TABLE: WidthRange = { least: 140, start: 396, most: 620 };
/** The room the bars at the top take from the machine, in pixels. */
const TOP = 52;
/** How far what floats stands from the stage's edges. */
const EDGE = 12;
/** The strip that is left of the changes while they are folded. */
const STRIP = 32;
/** How wide the switch is with its words. With less room beside what stands at the right it shows only its icons. */
const SWITCH = 340;
/** The bars at the right in a free part narrower than this keep only who builds. */
const BACK_FITS = 640;
/** Half as wide as the words over a half of Side by side, with some air. */
const HALF_NAME = 80;
/** In a narrower stage than this only one of the two panels is open at a time. */
const BOTH_FIT = 1000;

const MODES = () =>
  [
    { value: "overlay", label: t("compare.modes.overlay"), icon: still(Layers) },
    { value: "slider", label: t("compare.modes.slider"), icon: still(SeparatorVertical) },
    { value: "side", label: t("compare.modes.side"), icon: still(Columns2) },
  ] as const;

/**
 * The compare page: the STEP file the module is on (`from`) and a newer one that waits (`to`) in one 3D view, with all that changed, what to
 * check before the update, and the way to update. Nothing is saved until then: the module stays on its file.
 */
export function ComparePage({ workspace, module, from, to, motion, placement }: { workspace: Pick<OpenedWorkspace, "id" | "name">; module: Pick<ModuleSummary, "id" | "name">; from: ComparedFile; to: ComparedFile; motion: MotionFile; placement: Placement }) {
  const router = useRouter();
  const dark = useDark();
  const { covers } = useFold();
  const { choices } = useSavedChoices();
  const { canEdit } = useBuilder();
  const [versions] = useVersions(workspace.id, module.id);

  const view = useRef<CompareHandle>(null);
  const stage = useRef<HTMLDivElement>(null);
  const box = useBox(stage);
  const [state, setState] = useState<PreviewState>("loading");
  const [square, setSquare] = useState<number | null>(null);
  const [mode, setMode] = useState<CompareMode>("overlay");
  const [together, setTogether] = useState(true);
  const [folded, setFolded] = useState(false);
  const [panelWidth, setPanelWidth] = useKeptWidth("compare-changes", PANEL);
  const [cardWidth, setCardWidth] = useKeptWidth("compare-card", CARD);
  const [tableHeight, setTableHeight] = useKeptWidth("compare-table", TABLE);

  const [answers, setAnswers] = useState<UpdateAnswers>({});
  /** The questions you chose to answer with your own number or thing. */
  const [own, setOwn] = useState<ReadonlySet<string>>(new Set());
  const { first, preview, error, asking } = usePreview(workspace.id, module.id, to.id, answers);
  const before = useMemo(() => ({ motion, placed: placement }), [motion, placement]);
  const items = useMemo(() => (preview ? itemsOf(preview, before) : { questions: [], changes: [] }), [preview, before]);
  const all: Item[] = useMemo(() => [...items.questions, ...items.changes], [items]);

  // The one you look at, with its place in 3D as it was when you chose it: an answer that changes the list never moves the camera.
  const [chosen, setChosen] = useState<{ key: string; place: Item["place"] } | null>(null);
  const item = all.find(({ key }) => key === chosen?.key) ?? null;
  const choose = useCallback((next: Item | null) => setChosen(next && { key: next.key, place: next.place }), []);
  const chooseKey = (key: string) => choose(key === chosen?.key ? null : (all.find((each) => each.key === key) ?? null));

  const file = ({ id, madeAt }: ComparedFile, model: "model.glb" | "model-far.glb") => `/api/${moduleApi(workspace.id, module.id, `revisions/${id}/model/${model}`)}?made=${encodeURIComponent(madeAt)}`;
  const files = { before: { full: file(from, "model.glb"), far: file(from, "model-far.glb") }, after: { full: file(to, "model.glb"), far: file(to, "model-far.glb") } };
  const address = JSON.stringify(files);
  // The same value until something else is to show: the 3D view starts again for another one.
  const compared = useMemo<Compared | undefined>(() => first && { files: JSON.parse(address) as Compared["files"], parts: first.parts, went: first.went as unknown as Compared["went"], placement }, [first, address, placement]);

  const lit = chosen?.key;
  const pins = useMemo<ComparePin[]>(() => items.questions.map(({ key, at, place }) => ({ ...place, n: at, lit: key === lit })), [items, lit]);
  const tags = useMemo<CompareTag[]>(
    () => items.changes.filter(({ key, change }) => key === lit || (lit === undefined && (change.kind === "removed" || change.kind === "added"))).map(({ change, place }) => ({ ...place, text: becameText(change, before) })),
    [items, lit, before],
  );

  useStageMarks({ drawn: state === "ready" ? { level: "high", lowered: false, plain: false } : undefined, dark, backdropDark: dark });

  // ---- Where everything stands ----------------------------------------------------------------

  const wide = box?.width ?? 0;
  const side = mode === "side";
  const card = !side && item !== null;
  const narrow = wide < BOTH_FIT;
  const open = !side && !folded && !(narrow && card);
  const panel = Math.min(panelWidth, Math.max(PANEL.least, wide - STRIP));
  const right = card ? Math.min(cardWidth, Math.max(CARD.least, wide - STRIP)) : 0;
  const left = covers + (side ? 0 : open ? panel : STRIP);
  const table = side ? Math.min(tableHeight, Math.round((box?.height ?? 0) * 0.62)) : 0;
  const covered = { left, right, top: TOP, bottom: table };
  const free = wide - left - right;
  const bars = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLDivElement>(null);
  /** How much of the free part's left the module's name takes while it isn't on top of the changes. */
  const named = useBox(name)?.width ?? 0;
  /** Where the bars at the right begin: nothing goes further. */
  const until = wide - right - EDGE - (useBox(bars)?.width ?? 0) - EDGE;
  /** What stands at the left and right edges of the free part, moved with the panels. */
  const byLeft = { transform: `translate(${left}px, ${-table}px)` };
  const byRight = { transform: `translate(${-right}px, ${-table}px)` };

  // The card keeps what it showed while it slides out.
  const [shown, setShown] = useState<Item | null>(null);
  if (item && item !== shown) setShown(item);

  const answered = (question: UpdateQuestion): Answer => answerOf(question, answers);
  const asked = (question: UpdateQuestion): Asked => ({
    question,
    before,
    answer: answered(question),
    own: own.has(question.id),
    onAnswer(answer, byYou) {
      setAnswers((was) => ({ ...was, [question.id]: answer }));
      setOwn((was) => (byYou ? new Set([...was, question.id]) : new Set([...was].filter((id) => id !== question.id))));
    },
  });
  const reset = () => {
    choose(null);
    view.current?.resetView();
  };
  const alike: readonly Item[] = shown && "question" in shown ? items.questions : items.changes;
  const step = (by: 1 | -1) => shown && choose(alike[shown.at - 1 + by] ?? null);

  const escape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.defaultPrevented && !typing(event.target) && !menuOpen()) choose(null);
  });
  useEffect(() => {
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  useShortcut("fit", () => view.current?.fitView());
  useShortcut("resetView", reset);

  const done = () => {
    router.push(motionHref(workspace.id, module.id));
    router.refresh();
  };
  const updateButton = <Button size="sm" disabled={!canEdit || !preview || asking || error !== undefined} title={canEdit ? undefined : t("compare.startFirst")} />;
  const list: ListProps = {
    from: from.id,
    to: to.id,
    before,
    preview,
    items,
    chosen: item?.key ?? null,
    onChoose: chooseKey,
    answerOf: answered,
    update: (
      <>
        <span className="min-w-0 flex-1 text-(length:--fs-note) text-balance text-muted-foreground">{error ? <ErrorNote>{error}</ErrorNote> : t("compare.stays", { revision: from.id })}</span>
        {preview ? (
          <UpdateDialog trigger={<Button size="sm" {...updateButton.props}>{t("compare.update", { revision: to.id })}</Button>} from={from.id} to={to.id} fileName={to.fileName} before={before} preview={preview} items={items} answers={answers} answerOf={answered} versions={versions} onDone={done} />
        ) : (
          <Button size="sm" disabled>
            {t("compare.update", { revision: to.id })}
          </Button>
        )}
      </>
    ),
  };

  const failed = state === "failed" || (error !== undefined && !preview);
  return (
    <div
      ref={stage}
      className="stage-floor @container/stage absolute inset-0 overflow-clip max-md:top-band"
    >
      {compared && (
        <ComparePreview
          ref={view}
          compared={compared}
          mode={mode}
          together={together}
          dark={dark}
          covered={covered}
          pins={pins}
          tags={tags}
          chosen={chosen?.place ?? null}
          label={t("compare.view", { from: from.id, to: to.id })}
          onPick={(part) => choose(part ? (itemAt(all, part.side, part.path) ?? null) : null)}
          onSquare={setSquare}
          onState={setState}
          className={cn("absolute inset-0 transition-opacity duration-300", state !== "ready" && "opacity-0")}
        />
      )}
      {state !== "ready" && (
        <div style={{ transform: `translateX(${(left - right) / 2}px)` }} className="pointer-events-none absolute inset-0 grid place-items-center p-gutter">
          <p role="status" className="flex flex-col items-center gap-4 text-center text-[13px] text-muted-foreground">
            {failed ? <MonitorX aria-hidden size={24} strokeWidth={1.5} /> : <LoaderCircle aria-hidden size={24} strokeWidth={1.5} className="animate-spin motion-reduce:animate-none" />}
            {failed ? (error ?? t("compare.noView")) : t("compare.loading", { from: from.id, to: to.id })}
          </p>
        </div>
      )}
      {mode === "slider" && state === "ready" && <SliderLine view={view} from={from.id} to={to.id} />}
      {side && <Halves from={from.id} to={to.id} left={covers} table={table} lower={wide * 0.75 + HALF_NAME > until || (wide / 2 - covers) / 2 < SWITCH / 2 + HALF_NAME} />}

      {!side && (
        <Docked side="left" open={open} width={panel} away={covers} label={t("compare.changes")} resize={t("compare.resize")} range={PANEL} onWidth={setPanelWidth}>
          {/* The module's name stands on top of the panel. */}
          <div className="h-11 shrink-0" />
          <ChangesPanel {...list} onFold={() => setFolded(true)} />
        </Docked>
      )}
      {!side && !open && (
        <div data-side="left" style={{ transform: `translateX(${covers}px)` }} className="panel-ground on-stage absolute inset-y-0 left-0 flex w-8 flex-col items-center pt-14">
          <button type="button" title={t("compare.unfold")} onClick={() => (narrow && card ? choose(null) : setFolded(false))} className="item flex w-6.5 flex-col items-center gap-1.5 py-2 text-(length:--fs-row) font-medium">
            <Layers size={14} />
            <span className="leading-4 [writing-mode:vertical-rl] [&:not(:lang(zh))]:rotate-180">{t("compare.changes")}</span>
          </button>
        </div>
      )}
      <Docked side="right" open={card} width={right || cardWidth} away={0} label={shown?.title ?? ""} resize={t("compare.resize")} range={CARD} onWidth={setCardWidth}>
        {shown && <ChangeCard item={shown} all={alike.length} from={from.id} to={to.id} before={before} answering={"question" in shown ? asked(shown.question) : null} onStep={step} onClose={() => choose(null)} />}
      </Docked>
      {side && (
        <TableDock left={covers} height={table} onHeight={setTableHeight}>
          <ChangesTable
            {...list}
            asked={asked}
            onOpen={(key) => {
              setMode("overlay");
              choose(all.find((each) => each.key === key) ?? null);
            }}
          />
        </TableDock>
      )}

      <NameBar bar={name} docked={open} left={covers} workspaceId={workspace.id} module={module} width={panel} strip={!side && !open} />
      <Switch middle={side ? wide / 2 : left + free / 2} from={left + EDGE + (open ? 0 : named + 8)} until={until} mode={mode} onMode={setMode} />
      <div ref={bars} style={{ transform: `translateX(${-right}px)` }} className="flow absolute top-3 right-3 z-10 flex h-9 items-center gap-2">
        <Link href={modelHref(workspace.id, module.id)} className={cn(buttonVariants({ variant: "raised" }), free < BACK_FITS && "hidden")}>
          <span>{t("compare.back", { revision: from.id })}</span>
        </Link>
        <BuilderChip size="default" />
      </div>

      {state === "ready" && (
        <>
          <div style={byLeft} className="flow pointer-events-none absolute bottom-3 left-3 flex flex-col items-start gap-2">
            <ViewCube view={view} dark={dark} glass={choices.seeThrough} className="pointer-events-auto ml-2" />
            <Readouts square={square} cost={undefined} counters={{ fps: false, draws: false, triangles: false }} />
          </div>
          <div style={byRight} role="toolbar" aria-label={t("model.bar.name")} className="menu flow absolute right-3 bottom-3 flex items-center gap-1 p-1">
            <Tool label={t("shortcuts.names.resetView")} shortcut="resetView" render={<Button variant="quiet" size="icon-sm" onClick={reset} />}>
              <Scan size={16} />
            </Tool>
            <Tool label={t("shortcuts.names.fit")} shortcut="fit" render={<Button variant="quiet" size="icon-sm" onClick={() => view.current?.fitView()} />}>
              <Fullscreen size={16} />
            </Tool>
          </div>
          {side && (
            <div style={{ transform: `translateY(${-table}px)` }} className="flow pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
              <div className="menu pointer-events-auto p-1">
                <Button variant="quiet" size="sm" aria-pressed={together} onClick={() => setTogether(!together)}>
                  <Link2 />
                  {t("compare.together")}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** A panel that stands on one side of the 3D view, from top to foot, and slides out when it isn't `open`. Its inner edge changes its width. */
function Docked({ side, open, width, away, label, resize, range, onWidth, children }: { side: "left" | "right"; open: boolean; width: number; /** How much of its side the app's own side panel covers. */ away: number; label: string; resize: string; range: WidthRange; onWidth: (width: number) => void; children: ReactNode }) {
  const outward = side === "left" ? "right" : "left";
  const { edge } = useResizeEdge({ label: resize, side: outward, width, least: range.least, most: range.most, onWidth, onReset: () => onWidth(range.start) });
  const out = side === "left" ? -width : width;
  return (
    <section aria-label={label} data-side={side} inert={!open} style={{ [side]: 0, width, transform: `translateX(${open ? away : out}px)` }} className={cn("panel-ground panel-dock on-stage flow absolute inset-y-0 z-[5] flex flex-col", !open && "invisible")}>
      {children}
      <div {...edge} style={{ [outward]: -4 }} className={cn("pull-edge focus-ring absolute inset-y-0 z-20 w-2", side === "right" && "[--line:50%]")} />
    </section>
  );
}

/** The table's place along the whole foot. Its top edge changes how high it is. */
function TableDock({ left, height, onHeight, children }: { left: number; height: number; onHeight: (height: number) => void; children: ReactNode }) {
  const { edge } = useResizeEdge({ label: t("compare.resize"), side: "top", width: height, least: TABLE.least, most: TABLE.most, onWidth: onHeight, onReset: () => onHeight(TABLE.start) });
  return (
    <section aria-label={t("compare.changes")} data-side="bottom" style={{ left, height }} className="panel-ground on-stage absolute right-0 bottom-0 z-[5] flex flex-col">
      {children}
      <div {...edge} className="pull-edge focus-ring absolute inset-x-0 -top-1 z-20 h-2" />
    </section>
  );
}

/** What each half of Side by side shows, over its middle, with a hairline between the two. `lower` puts the words under the bars, when those leave no room beside them. */
/** What each half of Side by side shows, over its middle, with a hairline between the two. `lower` puts the words under the bars, when those leave no room beside them. */
function Halves({ from, to, left, table, lower }: { from: string; to: string; left: number; table: number; lower: boolean }) {
  const name = (word: string, revision: string) => (
    <span className="veil flex h-9 items-center gap-2 px-4 text-[13px] whitespace-nowrap">
      <span className="font-medium">{word}</span>
      <span className="text-muted-foreground tabular-nums">{revision}</span>
    </span>
  );
  const top = lower ? "top-15" : "top-3";
  return (
    <div style={{ bottom: table }} className="on-stage pointer-events-none absolute inset-x-0 top-0">
      <div aria-hidden className="absolute inset-y-0 left-1/2 w-px bg-foreground/25" />
      <div style={{ left }} className={cn("absolute right-1/2 flex justify-center", top)}>
        {name(t("compare.before"), from)}
      </div>
      <div className={cn("absolute right-0 left-1/2 flex justify-center", top)}>{name(t("compare.after"), to)}</div>
    </div>
  );
}

/** The module's name with the way back to its Overview: the first row of the open changes, or a small card of its own. */
function NameBar({ bar, docked, left, strip, width, workspaceId, module }: { bar: RefObject<HTMLDivElement | null>; docked: boolean; left: number; strip: boolean; width: number; workspaceId: string; module: Pick<ModuleSummary, "id" | "name"> }) {
  const { ref, hover } = useIconHover();
  return (
    <div ref={bar} style={{ transform: docked ? `translate(${left + 6}px, 6px)` : `translate(${left + EDGE + (strip ? STRIP : 0)}px, ${EDGE}px)`, maxWidth: docked ? width - 12 : 260 }} className={cn("menu flow absolute top-0 left-0 z-10 flex min-w-0 items-center gap-1 p-1", docked && "name-docked")}>
      <Tool label={t("model.nav.back", { workspace: module.name })} side="bottom" render={<Link href={moduleHref(workspaceId, module.id)} className={buttonVariants({ variant: "quiet", size: "icon-sm" })} {...hover} />}>
        <ArrowLeftIcon ref={ref} size={16} />
      </Tool>
      <h1 title={module.name} className="min-w-0 truncate pr-2.5 pl-1 max-md:hidden text-(length:--fs-title) font-semibold tracking-[-0.01em]">
        {module.name}
      </h1>
    </div>
  );
}

/** The switch between the three ways to compare: over the `middle`, or as near to it as the bars at the right (`until`) and the panel at the left (`from`) leave room. */
function Switch({ middle, from, until, mode, onMode }: { middle: number; from: number; until: number; mode: CompareMode; onMode: (mode: CompareMode) => void }) {
  const bar = useRef<HTMLDivElement>(null);
  const own = useBox(bar)?.width ?? 0;
  const at = Math.max(from, Math.min(middle - own / 2, until - own));
  return (
    <div ref={bar} style={{ transform: `translate(${Math.round(at)}px, ${EDGE}px)` }} className={cn("flow absolute top-0 left-0 z-10", own === 0 && "invisible")}>
      <Segmented floats label={t("compare.modes.label")} value={mode} onChange={onMode} choices={MODES()} icons={until - from < SWITCH} />
    </div>
  );
}
