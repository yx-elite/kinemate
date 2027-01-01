"use client";

import type { Cycle, ModuleSummary, MotionFile, OpenedWorkspace, Placement, UpdateAnswers, UpdateQuestion } from "@kinemate/schema";
import { type Compared, type CompareHandle, type CompareKind, type CompareMode, type ComparePin, ComparePreview, type CompareTag, type PreviewState, ViewCube } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Box, Columns2, FileDiff, Fullscreen, Layers, Link2, LoaderCircle, MonitorX, Scan, SeparatorVertical } from "lucide-react";
import { AnimatePresence } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useIconHover } from "@/components/animated-icon";
import type { StepFile } from "@/components/model/version-switch";
import { BuilderChip } from "@/components/builder-chip";
import { useBuilder } from "@/components/builder-state";
import { ArrowLeftIcon } from "@/components/icons/arrow-left";
import { SparklesIcon } from "@/components/icons/sparkles";
import { DisplayMenu } from "@/components/model/display-menu";
import { EmptyPanel } from "@/components/model/panel";
import { PanelFrame, type PanelNames, PanelSide, usePanelGrips } from "@/components/model/panel-frame";
import { EDGE, shareStack } from "@/components/model/panels";
import { Readouts } from "@/components/model/readouts";
import { STAGE_NOTE, STAGE_TOP } from "@/components/model/stage-card";
import { StageDrawer } from "@/components/model/stage-drawer";
import { Tool } from "@/components/model/stage-tools";
import { usePanels } from "@/components/model/use-panels";
import { useSavedChoices } from "@/components/saved-choices";
import { Segmented } from "@/components/segmented";
import { still } from "@/components/still-icon";
import { Tip } from "@/components/tip";
import { Button, buttonVariants } from "@/components/ui/button";
import { useBox } from "@/hooks/use-box";
import { useDark } from "@/hooks/use-dark";
import { useKept } from "@/hooks/use-kept";
import { useKeptWidth, type WidthRange } from "@/hooks/use-kept-width";
import { usePhone } from "@/hooks/use-phone";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { useStageMarks } from "@/hooks/use-stage-marks";
import { moduleApi, moduleHref, motionHref } from "@/lib/hrefs";
import { menuOpen, typing, useShortcut } from "@/lib/shortcuts";
import { ChangeCard } from "./change-card";
import { ChangesList, ChangesPanel, ChangesTitle, type Items, type ListProps } from "./changes-panel";
import { ChangesTable } from "./changes-table";
import { type Answer, answerOf, becameText, type Before, itemAt, type Item, itemsOf, measureOf } from "./compare-words";
import { useAsks } from "./use-asks";
import type { Asked } from "./question-answers";
import { FilePair } from "./file-pair";
import { SliderLine } from "./slider-line";
import { UpdateDialog } from "./update-dialog";
import { usePreview } from "./use-preview";

/** A STEP file to compare, with when its 3D model was made, so a remade one is loaded again. */
export type ComparedFile = StepFile & { madeAt: string };

/** How high the table under Side by side may be, and the most of the page it takes. */
const TABLE: WidthRange = { least: 140, start: 386, most: 620 };
const TABLE_MOST = 0.62;
/** How wide the list is while it floats, and the card beside it. */
const LIST: WidthRange = { least: 248, start: 288, most: 420 };
const CARD = 300;
/** The room the bars at the top take from the machine, in pixels, with the pins that stand on it. */
const TOP = 76;
/** The room under the machine, in pixels: less over the table, which has an edge of its own, and more on a phone, for its buttons. */
const [FOOT, FOOT_ON_TABLE, FOOT_ON_PHONE] = [24, 12, 104];
/** The least room for the machine between the list and the card while both float. With less, the list folds until you close the card. */
const LEAST = 320;
/** The most a phone's card takes of the page. */
const PHONE_CARD = 0.45;
/** The room the switch between the three ways takes with its words, and half of a name over a half. */
const SWITCH = 340;
const HALF_NAME = 80;

const [CHANGES_ICON, CHANGE_ICON] = [still(FileDiff), still(Box)];
/** This page has no chat. */
const LACKS = ["chat"] as const;
/** What the panels are called here. The details are of a question to answer (`check`), or of a change. */
const panelNames = (check: boolean): PanelNames => ({
  parts: { label: t("compare.changes"), icon: CHANGES_ICON },
  details: { label: t(check ? "compare.panel.check" : "compare.panel.change"), icon: CHANGE_ICON },
  chat: { label: t("model.panels.chat"), icon: SparklesIcon },
});
const NO_ITEMS: Items = { questions: [], changes: [] };

const MODES = () =>
  [
    { value: "overlay", label: t("compare.modes.overlay"), icon: still(Layers) },
    { value: "slider", label: t("compare.modes.slider"), icon: still(SeparatorVertical) },
    { value: "side", label: t("compare.modes.side"), icon: still(Columns2) },
  ] as const;

/**
 * The compare page: two STEP files of a module (`from` and `to`) in one 3D view, with all that changed. With `update`, `from` is the file
 * the module is on and `to` a newer one that waits: then it also shows what to check before the update, and the way to update. Nothing is
 * saved until then: the module stays on its file. Without it the page is only to look at, and you choose the two from `files`. The list
 * and the card of what you chose are panels, and stand where the panels of the other pages do.
 */
export function ComparePage({ workspace, module, from, to, files: choosable, on, update: updates }: { workspace: Pick<OpenedWorkspace, "id" | "name">; module: Pick<ModuleSummary, "id" | "name">; from: ComparedFile; to: ComparedFile; files: ComparedFile[]; on: string | null; update: { motion: MotionFile; placement: Placement; cycles: Pick<Cycle, "id" | "name">[] } | null }) {
  const router = useRouter();
  const dark = useDark();
  const phone = usePhone();
  const { choices } = useSavedChoices();
  const { canEdit } = useBuilder();

  const view = useRef<CompareHandle>(null);
  const stage = useRef<HTMLDivElement>(null);
  const box = useBox(stage);
  const [state, setState] = useState<PreviewState>("loading");
  const [square, setSquare] = useState<number | null>(null);
  const [mode, setMode] = useState<CompareMode>("overlay");
  const [together, setTogether] = useState(true);
  /** The one kind of change that shows, or null for all. */
  const [only, setOnly] = useState<CompareKind | null>(null);
  const [hidesSame, setHidesSame] = useState(false);
  /** Whether a phone's drawer with the list is open. */
  const [drawer, setDrawer] = useState(false);

  const [answers, setAnswers] = useState<UpdateAnswers>({});
  /** The questions you chose to answer with your own number or thing. */
  const [own, setOwn] = useState<ReadonlySet<string>>(new Set());
  const { first, preview, error, asking } = usePreview(workspace.id, module.id, to.id, answers, updates ? undefined : from.id);
  const kinora = useAsks(workspace.id, module.id, updates && to.id, answers);
  // How the machine stands: for two files only to look at, the helper says it with the first answer.
  const placement = updates?.placement ?? (first && "placement" in first ? first.placement : undefined);
  const { motion = null, cycles } = updates ?? {};
  const before = useMemo<Before | undefined>(() => placement && { motion, placed: placement, cycles }, [motion, placement, cycles]);
  const every = useMemo(() => (preview && before ? itemsOf(preview, before) : NO_ITEMS), [preview, before]);
  /** The ones that show now. A question always does. */
  const items = useMemo<Items>(() => (only ? { ...every, changes: every.changes.filter(({ change }) => change.kind === only) } : every), [every, only]);
  const all = useMemo<Item[]>(() => [...every.questions, ...every.changes], [every]);

  // The one you look at, with its place in 3D as it was when you chose it: an answer that changes the list never moves the camera.
  const [chosen, setChosen] = useState<{ key: string; place: Item["place"] } | null>(null);
  const item = all.find(({ key }) => key === chosen?.key) ?? null;
  const lit = chosen?.key;

  const file = ({ id, madeAt }: ComparedFile, model: "model.glb" | "model-far.glb") => `/api/${moduleApi(workspace.id, module.id, `revisions/${id}/model/${model}`)}?made=${encodeURIComponent(madeAt)}`;
  const files = { before: { full: file(from, "model.glb"), far: file(from, "model-far.glb") }, after: { full: file(to, "model.glb"), far: file(to, "model-far.glb") } };
  const address = JSON.stringify(files);
  // The same value until something else is to show: the 3D view starts again for another one.
  const compared = useMemo<Compared | undefined>(() => first && placement && { files: JSON.parse(address) as Compared["files"], parts: first.parts, went: first.went as unknown as Compared["went"], placement, looks: { before: first.materials.from, after: first.materials.to } }, [first, address, placement]);

  const pins = useMemo<ComparePin[]>(() => every.questions.filter(({ key }) => lit === undefined || key === lit).map(({ key, at, place }) => ({ ...place, n: at, lit: key === lit })), [every, lit]);
  const measure = useMemo(() => {
    const looked = all.find(({ key }) => key === lit);
    return looked && before ? measureOf(looked, before) : null;
  }, [all, lit, before]);
  // What is new and what is gone says so on the machine. Once you chose a change, only that one does, and only where no dimension says it better.
  const tags = useMemo<CompareTag[]>(
    () => !before ? [] : items.changes.filter(({ key, change: { kind } }) => (lit === undefined ? kind === "added" || kind === "removed" : key === lit)).map(({ key, change, place }) => ({ ...place, text: becameText(change, before), spare: key === lit && measure !== null })),
    [items, lit, before, measure],
  );

  useStageMarks({ drawn: state === "ready" ? { level: "high", lowered: false, plain: false, style: "shaded" } : undefined, dark, backdropDark: dark });

  // ---- Where everything stands ----------------------------------------------------------------

  const side = mode === "side";
  const [tableHeight, setTableHeight] = useKeptWidth("compare-table", TABLE);
  const [listWidth, setListWidth] = useKeptWidth("compare-list", LIST);
  const [listFold, keepListFold] = useKept("km-compare-list");
  const wide = box?.width ?? 0;
  const table = side ? Math.min(tableHeight, Math.round((box?.height ?? 0) * TABLE_MOST)) : 0;
  const panels = usePanels({ page: "compare", linked: false, phone, stage, bottom: table, here: () => true, lacks: LACKS });
  const names = panelNames(item !== null && "question" in item);
  const grips = usePanelGrips(panels, stage, names);
  // Under Side by side the table takes the place of both panels.
  const [left, right] = side ? [panels.nav, 0] : [panels.left + panels.nav, panels.right];
  /** Whether a panel floats in its usual corner, where the machine keeps clear of it. */
  const usual = (id: "parts" | "details") => !phone && !side && panels.floats(id) && !panels.at[id];
  const free = wide - left - right;
  const tight = item !== null && usual("parts") && usual("details") && free - listWidth - CARD - 2 * EDGE < LEAST;
  const listShut = listFold === "shut" || tight;
  const covered = {
    left: left + (usual("parts") && !listShut ? EDGE + listWidth : 0),
    right: right + (usual("details") && item ? EDGE + CARD : 0),
    top: phone && !side && item ? TOP + Math.round((box?.height ?? 0) * PHONE_CARD) : TOP,
    bottom: panels.dock + (side ? FOOT_ON_TABLE : phone ? FOOT_ON_PHONE : FOOT),
  };
  /** Whether the module's name is the first row of the left side. */
  const nameDocked = !side && panels.docks && panels.sides.left.open;
  const bars = useRef<HTMLDivElement>(null);
  const name = useRef<HTMLDivElement>(null);
  const named = useBox(name)?.width ?? 0;
  const until = wide - right - EDGE - (useBox(bars)?.width ?? 0) - EDGE;
  const byRight = { transform: `translate(${-right}px, ${-panels.dock}px)` };

  // ---- What you do ----------------------------------------------------------------------------

  const choose = (next: Item | null) => {
    setChosen(next && { key: next.key, place: next.place });
    if (next && panels.docks && !panels.floats("details")) panels.show("details");
    // With nothing chosen, a list that shares its place with the card comes back.
    if (!next && item && panels.fronts.has("details") && shareStack(panels.places, "parts", "details")) panels.show("parts");
  };
  const chooseKey = (key: string) => {
    choose(key === lit ? null : (all.find((each) => each.key === key) ?? null));
    // The drawer covers the machine, so it gives way to what you chose.
    setDrawer(false);
  };
  const pick = (part: { side: "before" | "after"; path: string } | null) => {
    const next = part ? (itemAt(all, part.side, part.path) ?? null) : null;
    // You can take a part of any kind in 3D. Then all kinds show again.
    if (next && "change" in next && only && next.change.kind !== only) setOnly(null);
    choose(next);
  };
  const showOnly = (kind: CompareKind | null) => {
    setOnly(kind);
    if (kind && item && "change" in item && item.change.kind !== kind) choose(null);
  };
  const answered = (question: UpdateQuestion): Answer => answerOf(question, answers);
  const asked = (question: UpdateQuestion): Asked => ({
    question,
    before: before!,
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

  // ---- What stands where ----------------------------------------------------------------------

  const why = canEdit ? t("compare.stays", { revision: from.id }) : t("compare.startFirst");
  const updateButton = (
    <Button data-guide={preview && canEdit ? "update" : undefined} size={phone ? "sm" : undefined} disabled={!preview || !canEdit || asking || error !== undefined} aria-description={why}>
      {t("compare.update", { revision: to.id })}
    </Button>
  );
  const update = updates && (
    <Tip label={why}>
      {/* A button that is off hears no pointer, so what holds it does. */}
      <span className="flex shrink-0">{preview && "questions" in preview && before ? <UpdateDialog trigger={updateButton} from={from.id} to={to.id} fileName={to.fileName} before={before} preview={preview} items={every} answers={answers} answerOf={answered} onDone={done} /> : updateButton}</span>
    </Tip>
  );
  const fromTo = updates && t("compare.fromTo", { from: from.id, to: to.id });
  const list: ListProps | null = preview && before
    ? { before, preview, items, chosen: lit ?? null, onChoose: chooseKey, answerOf: answered, only, onOnly: showOnly, hidesSame, onHideSame: setHidesSame }
    : null;
  /** The ones beside the chosen one, for the card's Previous and Next. */
  const alike: readonly Item[] = item && "question" in item ? items.questions : items.changes;
  const at = alike.findIndex(({ key }) => key === lit);
  const card = item && before && <ChangeCard key="card" item={item} at={at + 1} all={alike.length} before={before} asked={"question" in item ? asked(item.question) : null} kinora={kinora} onStep={(by) => choose(alike[at + by] ?? item)} onClose={() => choose(null)} />;
  const failed = state === "failed" || (error !== undefined && !preview);

  return (
    <div ref={stage} className="stage-floor @container/stage absolute inset-0 overflow-clip max-md:top-band">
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
          measure={measure}
          chosen={chosen?.place ?? null}
          only={only}
          hidesSame={hidesSame}
          grid={choices.floorGrid}
          label={t("compare.view", { from: from.id, to: to.id })}
          onPick={pick}
          onSquare={setSquare}
          onState={setState}
          className={cn("absolute inset-0 transition-opacity duration-300", state !== "ready" && "opacity-0")}
        />
      )}
      {state !== "ready" && (
        <div style={{ transform: `translateX(${Math.round((left - right) / 2)}px)` }} className="pointer-events-none absolute inset-0 grid place-items-center p-gutter">
          <p role="status" className="flex flex-col items-center gap-4 text-center text-[13px] text-muted-foreground">
            {failed ? <MonitorX aria-hidden size={24} strokeWidth={1.5} /> : <LoaderCircle aria-hidden size={24} strokeWidth={1.5} className="animate-spin motion-reduce:animate-none" />}
            {failed ? (error ?? t("compare.noView")) : t("compare.loading", { from: from.id, to: to.id })}
          </p>
        </div>
      )}
      {mode === "slider" && state === "ready" && <SliderLine view={view} from={from.id} to={to.id} />}
      {side && <Halves from={from.id} to={to.id} left={left} table={panels.dock} lower={wide * 0.75 + HALF_NAME > until || (wide / 2 - left) / 2 < SWITCH / 2 + HALF_NAME || (wide / 2 - left) / 2 - HALF_NAME < EDGE + named} />}

      {state === "ready" && (
        <>
          <div style={{ transform: `translate(${left}px, ${-panels.dock}px)` }} className="flow pointer-events-none absolute bottom-3 left-3 flex flex-col items-start gap-2 max-md:bottom-16">
            {/* Half of a phone is too narrow for both the cube and the machine. */}
            {!(phone && side) && <ViewCube view={view} dark={dark} glass={choices.seeThrough} className="pointer-events-auto ml-2" />}
            <Readouts square={square} cost={undefined} counters={{ fps: false, draws: false, triangles: false }} />
          </div>
          <div style={byRight} role="toolbar" aria-label={t("model.bar.name")} className="menu flow absolute right-3 bottom-3 flex items-center gap-1 p-1">
            <Tool label={t("shortcuts.names.resetView")} shortcut="resetView" render={<Button variant="quiet" size="icon-sm" onClick={reset} />}>
              <Scan size={16} />
            </Tool>
            <Tool label={t("shortcuts.names.fit")} shortcut="fit" render={<Button variant="quiet" size="icon-sm" onClick={() => view.current?.fitView()} />}>
              <Fullscreen size={16} />
            </Tool>
            <DisplayMenu />
          </div>
          {side && (
            <div style={{ transform: `translateY(${-panels.dock}px)` }} className="flow pointer-events-none absolute inset-x-0 bottom-3 flex justify-center max-md:justify-start max-md:pl-3">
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
      {!phone && (
        <>
          {(["left", "right"] as const).map((at) => (
            <PanelSide key={at} side={at} panels={panels} names={names} grips={grips} here={() => true} shown={!side} />
          ))}
          <PanelFrame id="parts" label={t("compare.changes")} panels={panels} place={grips.place("parts")} shown={!side} float={{ corner: { top: 60, left: EDGE }, width: listWidth, range: LIST, onWidth: setListWidth, resize: t("compare.resize") }}>
            <ChangesPanel fromTo={fromTo} list={list} shut={listShut} onShut={(shut) => (tight ? choose(null) : keepListFold(shut ? "shut" : "open"))} />
          </PanelFrame>
          <PanelFrame id="details" panels={panels} place={grips.place("details")} shown={!side} float={{ corner: { top: 60, right: EDGE }, bare: true }}>
            {!item && !panels.floats("details") && <EmptyPanel title={t("compare.empty")}>{t("compare.emptyDetail")}</EmptyPanel>}
            <div className={cn("pointer-events-none flex min-h-0 flex-col", panels.floats("details") ? "items-end" : "absolute inset-0")}>
              <AnimatePresence>{card}</AnimatePresence>
            </div>
          </PanelFrame>
        </>
      )}
      {side && (
        <TableDock left={panels.nav} flush={panels.flush} height={table} onHeight={setTableHeight}>
          <ChangesTable
            fromTo={fromTo}
            list={list}
            asked={asked}
            onOpen={(key) => {
              setMode("overlay");
              choose(all.find((each) => each.key === key) ?? null);
            }}
          />
        </TableDock>
      )}

      <NameBar bar={name} docked={nameDocked} left={nameDocked ? panels.nav : left} workspaceId={workspace.id} module={module} width={panels.sides.left.covers}>
        {!updates && <FilePair workspaceId={workspace.id} moduleId={module.id} from={from.id} to={to.id} files={choosable} on={on} />}
      </NameBar>
      <Switch middle={side ? wide / 2 : left + free / 2} from={left + EDGE + (nameDocked ? 0 : named + 8)} until={until} mode={mode} onMode={setMode} />
      <div ref={bars} style={{ transform: `translateX(${-right}px)` }} className="flow absolute top-3 right-3 z-10 flex h-9 items-center gap-2">
        {!phone && update}
        {updates && <BuilderChip size="default" />}
      </div>
      {/* The answers so far stay on the page when the helper couldn't work out the last one. */}
      {error !== undefined && preview && (
        <div style={{ transform: `translateX(${Math.round((left - right) / 2)}px)` }} className={cn(STAGE_TOP, "flow z-10")}>
          <div role="alert" className={STAGE_NOTE}>
            {error}
            <Button variant="raised" size="sm" onClick={() => setAnswers((was) => ({ ...was }))}>
              {t("common.tryAgain")}
            </Button>
          </div>
        </div>
      )}

      {/* On a phone the list is a drawer, and what you chose is a card under the bar. */}
      {phone && (
        <>
          <div style={byRight} className="flow absolute right-3 bottom-16 flex items-center gap-2">
            {list && !side && (
              <StageDrawer label={t("compare.changes")} close={t("compare.shut")} trigger={t("compare.changes")} open={drawer} onOpenChange={setDrawer} title={<div className="-ml-1 flex items-center gap-2"><ChangesTitle fromTo={fromTo} /></div>}>
                <ChangesList {...list} />
              </StageDrawer>
            )}
            {update}
          </div>
          {!side && <div style={{ maxHeight: `${PHONE_CARD * 100}%` }} className="absolute top-14 right-3 flex w-72 max-w-[calc(100%-1.5rem)] flex-col items-end">{card}</div>}
        </>
      )}
      {!phone && grips.layer}
    </div>
  );
}

/** The table's place along the whole foot, or a card of its own while the panels float. Its top edge changes how high it is. */
function TableDock({ left, flush, height, onHeight, children }: { left: number; flush: boolean; height: number; onHeight: (height: number) => void; children: ReactNode }) {
  const { edge } = useResizeEdge({ label: t("compare.resize"), side: "top", width: height, least: TABLE.least, most: TABLE.most, onWidth: onHeight, onReset: () => onHeight(TABLE.start) });
  return (
    <section aria-label={t("compare.changes")} data-side="bottom" style={flush ? { left, height } : { left: left + EDGE, right: EDGE, bottom: EDGE, height }} className={cn("on-stage absolute z-[5] flex flex-col", flush ? "panel-ground right-0 bottom-0" : "menu overflow-hidden p-0")}>
      {children}
      <div {...edge} className="pull-edge focus-ring absolute inset-x-0 -top-1 z-20 h-2" />
    </section>
  );
}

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

/** The module's name with the way back, and what else stands in its row: the first row over an open left side, or a small card of its own. */
function NameBar({ bar, docked, left, width, workspaceId, module, children }: { bar: RefObject<HTMLDivElement | null>; docked: boolean; left: number; width: number; workspaceId: string; module: Pick<ModuleSummary, "id" | "name">; children: ReactNode }) {
  const { ref, hover } = useIconHover();
  return (
    <div ref={bar} style={{ transform: docked ? `translate(${left + 6}px, 6px)` : `translate(${left + EDGE}px, ${EDGE}px)`, maxWidth: docked ? width - 12 : children ? 440 : 300 }} className={cn("menu flow absolute top-0 left-0 z-10 flex min-w-0 items-center gap-1 p-1", docked && "name-docked")}>
      <Tool label={t("model.nav.back", { workspace: module.name })} side="bottom" render={<Link href={moduleHref(workspaceId, module.id)} className={buttonVariants({ variant: "quiet", size: "icon-sm" })} {...hover} />}>
        <ArrowLeftIcon ref={ref} size={16} />
      </Tool>
      {!docked && <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border max-md:hidden" />}
      <h1 data-says={module.name} className="min-w-0 truncate pr-2.5 pl-1 max-md:hidden text-(length:--fs-title) font-semibold tracking-[-0.01em]">
        {module.name}
      </h1>
      {children}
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
