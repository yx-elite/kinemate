"use client";

import { applyChanges, type ArrowChoices, type ArrowShow, type Belt, type ChangedStep, type ChosenShot, type ChosenStep, type DrawnBox, FIRST_CYCLE, type Group, type MotionFile, type MotionStep, moveFrom, ownerOf, placesOf, type StepSeeThrough, timing as timingOf } from "@kinemate/schema";
import { type MoveArrow, type PreviewHandle, useGlass } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Boxes, Check, ChevronDown, CirclePause, LocateFixed, MessageSquare, MoveRight, Pause, Pencil, Play, Plus, Repeat, SkipBack, Spline, SquarePen, StepForward, TrendingUp, Undo2 } from "lucide-react";
import { animate, AnimatePresence, useReducedMotion } from "motion/react";
import { type CSSProperties, Fragment, type RefObject, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type MenuEntry, PartMenu } from "@/components/model/part-menu";
import { type PanelPlace, PanelProvider } from "@/components/model/panel";
import { menuOpen, Tool, typing } from "@/components/model/stage-tools";
import { Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { Wave } from "@/components/wave";
import { useShortcut } from "@/lib/shortcuts";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useKept } from "@/hooks/use-kept";
import { useKeptWidth } from "@/hooks/use-kept-width";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { useWindowKeys } from "@/hooks/use-window-keys";
import { drawn } from "@/lib/drawn";
import { without } from "@/lib/without";
import { ShotCard } from "@/components/tour/shot-card";
import type { CameraLine } from "@/components/tour/use-camera-line";
import type { FilmHidingState } from "@/components/tour/use-film-hiding";
import type { Showcase } from "@/components/tour/use-showcase";
import { pressShot, useCameraRow } from "./camera-row";
import { type Cursor, type Ghost, TimelineChart } from "./chart";
import type { KinoraAct } from "../kinora-act";
import type { Cycles } from "../use-cycles";
import type { MotionState } from "../use-motion";
import { CURSOR_GLIDE_S, setKinoraActing } from "./kinora-cursor";
import { NAMES } from "./scale";
import { CycleStrip, NewCycleRow, useStripHeight } from "./cycle-strip";
import { CycleTime } from "./cycle-time";
import { approvedOf } from "./approve-check";
import { timeWords } from "./hover-card";
import { newStep, NUDGE, nudged, removal, restingLast, type Row, sectionsOf, stepOrder } from "./layout";
import { huesOf } from "./rows";
import { StepCard } from "./step-card";
import { StepList } from "./step-list";
import { SpeedMenu } from "./speed-menu";
import { speedOf, useFilmPlayer } from "./use-film-player";
import { usePlayer } from "./use-player";
import { fixed, round, wordsFor } from "./words";

/** How tall the open dock may be, in pixels. */
const HEIGHT = { least: 132, start: 300, most: 600 };
/** How tall its bar is, which is all that shows of a folded dock. */
const BAR = 40;
/** With more carried things than this, their rows start folded. */
const MANY_CARRIED = 8;

type Props = {
  view: RefObject<PreviewHandle | null>;
  /** The motion that plays, a draft or saved, and the one path to change it. Shows only with a motion. */
  state: MotionState;
  /** The cycles of the module: the one that is open is the motion here. */
  cycles: Cycles;
  /** Begins a message to Kinora about a new cycle. */
  onAskCycle?: () => void;
  /** Whether this window builds: it accepts a draft and changes the motion. */
  canEdit: boolean;
  /** Why nobody changes this timeline, the builder neither, such as while it plays a saved version. */
  viewingWhy?: string;
  /** Where the chosen step's card goes: the details panel. */
  cardPlace: HTMLElement | null;
  /** Where that panel stands, so the card knows whether it fills a side or floats. */
  cardPanel: PanelPlace;
  /** Hears which step you chose, or null once none is, so the stage opens the details panel. */
  onChosen?: (step: string | null) => void;
  /** Called when you choose or add a step yourself, so its card comes to the front. Never when Kinora shows one: that must not cover its chat. */
  onOpenCard?: () => void;
  /** Whether the timeline runs from edge to edge along the bottom, as the panels at its sides do, and doesn't float as a card. */
  flush?: boolean;
  /** How wide the column of names is, in pixels: as wide as the panel over it, so their edges are one line. */
  names?: number;
  /** Where each group stands as drawn, in mm, once the 3D view knows: it puts each group under its nearest station. */
  middles?: ReadonlyMap<string, readonly [number, number, number]>;
  /** Each group's box as drawn, in mm, once the 3D view knows: it places what the machine carries, so its rows show who holds it. */
  boxes?: ReadonlyMap<string, DrawnBox>;
  /** Opens the chat with Kinora about these steps or shots, as chips above its box. */
  onAsk: (about: (ChosenStep | ChosenShot)[]) => void;
  /** Asks Kinora for a showcase tour: its words go in the chat's box, for you to change and send. */
  onAskTour: () => void;
  /** The showcase tour, and its line on the timeline: the camera's row, and what the stage shows of it. */
  showcase: Showcase;
  camera: CameraLine;
  /** What the tour's film hides. `onFindHidden` lists all of it in the parts tree, for a shot or the whole tour with none: undefined where the tree can't show then. */
  film: FilmHidingState;
  onFindHidden?: (shot?: string) => void;
  /** The part chosen on the stage, and its name. */
  part: { path: string; name: string } | null;
  /** Counts the clicks beside the machine: each one leaves no step chosen. */
  clears: number;
  /** Marks the parts of the chosen step's group or belt in 3D. */
  onMark: (paths: readonly string[]) => void;
  /** Shows the chosen step's move in 3D as an arrow: which way and how far. Null for none. */
  onArrow: (arrow: MoveArrow | null) => void;
  /** Which belts and groups always or never show their motion arrow, for everyone. */
  arrows: ArrowChoices;
  /** Changes them, for the window that builds: each row's menu then has an Arrow line. */
  onArrows?: (arrows: ArrowChoices) => void;
  /** Opens the card that edits a belt, slide or turn itself, while you can. */
  onEdit?: (id: string) => void;
  /** Hears the motion as you drag a bar or as Kinora's cursor acts it out, for the 3D view to play; null once that ends. */
  onTrying: (motion: MotionFile | null) => void;
  /** On a phone the dock holds the step list only. */
  phone: boolean;
  /** Hears how tall the dock stands, so the 3D view and the cards keep above it. */
  onHeight: (pixels: number) => void;
  /**
   * What Kinora does here: `ghost`, the motion as its waiting change would make it, which plays
   * meanwhile, with that change's `pending` steps; and `acts`, what it did since the page opened,
   * which its cursor acts out in turn.
   */
  kinora?: { ghost: MotionFile | null; pending: readonly ChangedStep[] | null; acts: readonly KinoraAct[] };
};

const NO_ACTS: readonly KinoraAct[] = [];
/**
 * The choices of a row's Arrow line, for a belt and for a slide or turn. "auto" leaves it to the rule,
 * so it is named by what the rule does: a belt's chevrons flow always, and a slide or turn shows its
 * arrow on a long move.
 */
const arrowShows = (row: "belt" | "move"): { id: ArrowShow | "auto"; label: string }[] =>
  row === "belt"
    ? [
        { id: "auto", label: t("timeline.menu.arrows.belt.always") },
        { id: "stops", label: t("timeline.menu.arrows.belt.stops") },
        { id: "never", label: t("timeline.menu.arrows.belt.never") },
      ]
    : [
        { id: "auto", label: t("timeline.menu.arrows.move.auto") },
        { id: "always", label: t("timeline.menu.arrows.move.always") },
        { id: "never", label: t("timeline.menu.arrows.move.never") },
      ];

/** `arrows` with the belt or group `id` set to `show`: Auto takes its choice out. */
function withArrow(arrows: ArrowChoices, id: string, show: ArrowShow | "auto"): ArrowChoices {
  const others = Object.fromEntries(Object.entries(arrows).filter(([named]) => named !== id));
  return show === "auto" ? others : { ...others, [id]: show };
}
/** How long Kinora's cursor takes to act out one step's change, after it glided there. */
const GESTURE_S = 0.5;
/** At most this many steps of one change are acted out: the rest just show. */
const MOST_GESTURES = 3;

/** Waits for `done`, or less when `signal` aborts: then `stop` runs first. */
const until = (done: { then: (resolve: () => void) => unknown }, signal: AbortSignal, stop = () => {}) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    // A stopped animation never settles, so the abort ends the wait itself.
    signal.addEventListener("abort", () => (stop(), resolve()), { once: true });
    void done.then(() => resolve());
  });

/** Waits `ms`, or less when `signal` aborts. */
const pause = (ms: number, signal: AbortSignal) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return until(new Promise((resolve) => (timer = setTimeout(resolve, ms))), signal, () => clearTimeout(timer));
};

/** What the stage shows: what the tour's camera sees at the playhead, or whatever you look at. */
const views = () =>
  [
    { value: "camera", label: t("tour.cameraView"), guide: "camera-view" },
    { value: "free", label: t("timeline.dock.freeView") },
  ] as const;

/** The motion with step `id` as `step`: changed, or added when it isn't there. */
function withStep(motion: MotionFile, id: string, step: MotionStep): MotionFile {
  return applyChanges(motion, [motion.steps.some((found) => found.id === id) ? { change: "step", step } : { change: "add", step }]);
}

/** A step part of the way, `t` from 0 to 1, from `from` to `to`: where it starts and how long it takes slide; the rest switches half way. */
function between(from: MotionStep, to: MotionStep, t: number, starts: readonly [number, number]): MotionStep {
  const shape = t < 0.5 ? from : to;
  const seconds = starts[0] + (starts[1] - starts[0]) * t;
  const start = t >= 1 || starts[0] === starts[1] ? shape.start : seconds > 0 ? { first: true as const, wait: seconds } : { first: true as const };
  return { ...shape, id: to.id, start, time: Math.max(NUDGE, from.time + (to.time - from.time) * t) };
}

/**
 * The dock under the 3D view on the Motion page: play, pause, go round again, how fast, the time,
 * Next step and Pause after each step, the cycle time, and the cycle as a timeline or a numbered
 * list. Drag its top edge to make it taller, or fold it to its bar: it glides shut, and what stands
 * above it hears the new height at once, so everything moves together. Space plays and pauses, and
 * the arrow keys go to the step before or after, anywhere on the page but in a text field. Escape
 * closes the chosen step.
 */
export function TimelineDock({ view, state, cycles, onAskCycle, canEdit, viewingWhy, cardPlace, cardPanel, onChosen, onOpenCard, flush = false, names, middles, boxes, onAsk, onAskTour, showcase, camera, film, onFindHidden, part, clears, onMark, onArrow, arrows, onArrows, onEdit, onTrying, phone, onHeight, kinora }: Props) {
  /** The motion as it plays: Kinora's change as a preview while its card waits, or the motion itself. */
  const saved = kinora?.ghost ?? state.motion!;
  /** You change the motion only while no change of Kinora's waits: Accept or Reject it first. */
  const canChange = state.canChange && !kinora?.ghost;
  const base = useMemo(() => timingOf(saved.steps), [saved]);
  /** The step as you drag its bar, shown on the timeline before it is saved, and the motion you drag it on. */
  const [preview, setPreview] = useState<{ step: MotionStep; on: MotionFile } | null>(null);
  const dragFrame = useRef<number | null>(null);
  const dragPending = useRef<{ step: MotionStep; on: MotionFile } | null>(null);
  useEffect(
    () => () => {
      if (dragFrame.current !== null) cancelAnimationFrame(dragFrame.current);
    },
    [],
  );
  // A drag shows only on the motion it began on: a new draft or Kinora's change ends it before it is applied.
  const dragged = canChange && preview?.on === saved ? preview.step : null;
  if (preview && !dragged) setPreview(null);
  /** The step as Kinora's cursor acts out its change, part of the way from before to after. */
  const [acting, setActing] = useState<MotionStep | null>(null);
  const [cursor, setCursor] = useState<Cursor | null>(null);
  /** The cycle the ruler holds while the cursor acts, the longer of before and after, so the bars don't zoom under it. */
  const [held, setHeld] = useState(0);
  const motion = useMemo(() => (acting ? withStep(saved, acting.id, acting) : dragged ? applyChanges(saved, [{ change: "step", step: dragged }]) : saved), [saved, dragged, acting]);
  const timing = useMemo(() => (dragged || acting ? timingOf(motion.steps) : base), [motion, dragged, acting, base]);
  // The 3D view plays the bar as you drag it, or as Kinora's cursor acts it out, and the motion itself again after.
  const trying = dragged || acting ? motion : null;
  useEffect(() => onTrying(trying), [trying, onTrying]);
  useEffect(() => () => onTrying(null), [onTrying]);
  const real = state.motion!;
  /** The motion's own timing, without Kinora's waiting change. */
  const realTiming = useMemo(() => (kinora?.ghost ? timingOf(real.steps) : base), [kinora?.ghost, real, base]);
  /** Kinora's waiting change on the timeline: its steps see-through where they would be, and where each stood before. */
  const pending = kinora?.ghost ? kinora.pending : null;
  const ghost = useMemo((): Ghost | undefined => {
    if (!pending) return undefined;
    const { times } = realTiming;
    const was = pending.flatMap(({ id, before }) => {
      const at = before && times.get(id);
      return before && at ? [{ id, owner: ownerOf(before), start: at.start, end: at.end }] : [];
    });
    return { ids: new Set(pending.flatMap((step) => (step.after ? [step.id] : []))), was };
  }, [pending, realTiming]);
  /** What Kinora's waiting change touches, in words, such as "1 shot". */
  const changing = camera.wholeWaits ? t("tour.changes.whole") : camera.waiting ? t("counts.shots", { count: camera.waiting.length }) : pending ? t("counts.steps", { count: pending.length }) : null;
  const order = useMemo(() => stepOrder(saved.steps, base.times), [saved, base]);
  const words = useMemo(() => wordsFor(saved, saved.steps), [saved]);
  const player = useFilmPlayer(usePlayer(view, base, order), camera);
  /** Who holds each carried thing through the cycle, as the 3D view plays it. */
  const places = useMemo(() => placesOf(motion, boxes), [motion, boxes]);
  const changeStep = (step: MotionStep) => state.change([{ change: "step", step }]);
  /** Changes a group or belt itself: what it is mounted on, or from where a group carries what stands on it. */
  const changeFound = (changed: Group | Belt) => {
    const swap = <T extends { id: string }>(all: readonly T[], one: T) => all.map((found) => (found.id === one.id ? one : found));
    const [belts, groups] = "kind" in changed ? [saved.belts, swap(saved.groups, changed)] : [swap(saved.belts, changed), saved.groups];
    return state.change([{ change: "found", belts, groups, stations: saved.stations }]);
  };
  /** The parts of the belt or group a step moves, runs or passes. */
  const partsOf = (id: string) => [...saved.groups, ...saved.belts].find((found) => found.id === id)?.parts ?? [];
  /** Accepts or removes the parts Kinora named to turn see-through while the chosen step plays. */
  const changeGlass = (step: MotionStep, glass: StepSeeThrough | null) => state.change([{ change: "step", step: { ...without(step, "seeThrough"), ...(glass && { seeThrough: glass }) } }], true);
  const [find, setFind] = useState("");
  const several = cycles.all.length > 1;
  const sorts = several && motion.steps.length > 0;
  const all = useMemo(() => {
    const sections = sectionsOf(motion, timing.times, middles);
    return sorts ? restingLast(sections) : sections;
  }, [motion, timing, middles, sorts]);
  const hues = useMemo(() => huesOf(all, motion), [all, motion]);
  const count = useMemo(() => all.reduce((sum, section) => sum + section.rows.length, 0), [all]);
  const sections = useMemo(() => {
    const text = find.trim().toLowerCase();
    if (!text) return all;
    const parts = new Map([...motion.belts, ...motion.groups].map((thing) => [thing.id, thing.parts]));
    const fits = (id: string, name: string) => name.toLowerCase().includes(text) || (parts.get(id) ?? []).some((path) => path.toLowerCase().includes(text));
    return all.map((section) => ({ ...section, rows: section.rows.filter((row) => fits(row.id, row.name)) })).filter((section) => section.rows.length > 0);
  }, [all, motion, find]);
  // A machine that carries many things, such as cartons, opens with their rows folded: they would bury what moves.
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set([t("timeline.sections.atRest"), ...all.flatMap((section) => (section.carried && section.rows.length > MANY_CARRIED ? [section.name] : []))]));
  const fold = useCallback((name: string) => setFolded((now) => new Set(now.has(name) ? [...now].filter((other) => other !== name) : [...now, name])), []);
  const [selected, setSelected] = useState<string | null>(null);
  /** The row of cycles at the foot, which one cycle alone doesn't have. It stays while the timeline is folded. */
  const stripHeight = useStripHeight();
  const strip = several ? stripHeight : 0;
  const builds = canEdit && !viewingWhy;
  const adds = { cycles, waits: state.draft || Boolean(kinora?.ghost), onAsk: onAskCycle };
  const [shutKept, keepShut] = useKept("km-timeline");
  const shut = shutKept === "shut";
  const [listKept, keepList] = useKept("km-timeline-view");
  const list = phone || listKept === "steps";
  const [chainKept, keepChain] = useKept("km-timeline-chain");
  const chainOn = chainKept === "on";
  const [linksKept, keepLinks] = useKept("km-timeline-links");
  const linksOn = linksKept === "on";
  /** Where the timeline puts its zoom buttons: in this bar. */
  const [tools, setTools] = useState<HTMLElement | null>(null);
  const [height, setHeight] = useKeptWidth("km-timeline-height", HEIGHT);
  const { edge } = useResizeEdge({ label: t("timeline.dock.resize"), side: "top", width: height, least: HEIGHT.least, most: HEIGHT.most, onWidth: setHeight, onReset: () => setHeight(HEIGHT.start) });

  /** Marks a step, its parts and its start, whoever asked for it, in place of a shot, and gives the stage back to you. */
  const show = (step: MotionStep) => {
    camera.choose(null);
    camera.setMode("free");
    setSelected(step.id);
    onMark(partsOf(ownerOf(step)));
    player.seek(base.times.get(step.id)!.start);
  };
  /** You choose a step: its card comes to the front as well. */
  const choose = (step: MotionStep) => {
    show(step);
    onOpenCard?.();
  };
  const close = () => {
    setSelected(null);
    onMark([]);
  };
  const openShot = (id: string) => {
    camera.open(id);
    onOpenCard?.();
  };
  const cameraRow = useCameraRow({ camera, showcase, film, onFindHidden: onFindHidden && (() => onFindHidden()), canEdit: canEdit && !viewingWhy, selected: part, onOpen: openShot, onPlay: () => camera.clock.play(speedOf(player.settings)), onPause: () => player.playing && player.toggle(), onAsk: onAskTour });
  /** Opens the card of a row's belt, slide or turn itself. It can't be edited over the film. */
  const editRow = (row: Row) => onEdit?.(row.id);
  /** Adds a step on `row` at `seconds`, or at the playhead, and opens its card. */
  const add = (row: Row, seconds?: number) => {
    const at = seconds ?? player.now();
    const step = newStep(saved, base.times, row, at, places.thing(row.id, at)?.on);
    if (!state.change([{ change: "add", step }])) return;
    camera.choose(null);
    camera.setMode("free");
    setSelected(step.id);
    onMark(partsOf(row.id));
    onOpenCard?.();
  };
  /** Takes a step away. Steps that waited for it keep their place in time, waiting for another. Undo brings it back. */
  const remove = (step: MotionStep) => {
    if (state.change(removal(saved.steps, base.times, step.id))) close();
  };
  /** Approves a row's steps, or takes their approval away once all of them are approved. */
  const approveRow = (row: Row) => state.approve(row.steps.map((step) => step.id), approvedOf(row.steps) !== "all");
  /** While the tour plays on the whole stage, the keys are the tour's. */
  const touring = showcase.player.state !== null;
  /** Whether you change the tour's shots here: without a step there is no cycle to film, and a change of Kinora's that waits is answered first. */
  const shotsChange = canEdit && !viewingWhy && !phone && !touring && timing.cycle > 0 && !camera.waiting;
  // A right-click on a step or a row opens its menu. Each line is something its card or row does too.
  const [menu, setMenu] = useState<{ on: { step: MotionStep } | { row: Row }; at: { x: number; y: number } } | null>(null);
  const asking = (steps: readonly MotionStep[]) => onAsk(steps.map((step) => ({ id: step.id, words: t("timeline.about", { name: words.nameOf(ownerOf(step)), says: words.what(step) }) })));
  const menuOf = (on: { step: MotionStep } | { row: Row }): MenuEntry[] => {
    const approves = state.canApprove && !kinora?.ghost;
    if ("step" in on) {
      const { step } = on;
      return [
        { label: t("timeline.menu.openStep"), icon: SquarePen, onClick: () => choose(step) },
        ...(canEdit ? [{ label: t("common.chat"), icon: MessageSquare, onClick: () => asking([step]) }] : []),
        ...(approves ? [{ label: t(step.approved ? "timeline.menu.unapprove" : "timeline.menu.approve"), icon: step.approved ? Undo2 : Check, onClick: () => state.approve([step.id], !step.approved) }] : []),
      ];
    }
    const { row } = on;
    return [
      { label: t("timeline.menu.showParts"), icon: Boxes, onClick: () => onMark(partsOf(row.id)) },
      ...(canChange ? [{ label: t("timeline.menu.addStep"), icon: Plus, onClick: () => add(row) }] : []),
      ...(canChange && onEdit && row.kind !== "carried" ? [{ label: t("timeline.menu.editMove"), icon: Pencil, onClick: () => editRow(row) }] : []),
      ...(shotsChange && row.kind !== "belt" ? [{ label: t("timeline.menu.followInShot"), icon: LocateFixed, onClick: () => camera.filmThing({ id: row.id, name: row.name }, true) }] : []),
      ...(canEdit && row.steps.length > 0 ? [{ label: t("timeline.menu.chatAboutRow"), icon: MessageSquare, onClick: () => asking(row.steps) }] : []),
      ...(approves && row.steps.length > 0 ? [{ label: t(approvedOf(row.steps) === "all" ? "timeline.menu.unapproveRow" : "timeline.menu.approveRow"), icon: approvedOf(row.steps) === "all" ? Undo2 : Check, onClick: () => approveRow(row) }] : []),
      ...(onArrows && row.kind !== "carried"
        ? [{ label: t("timeline.menu.arrow"), icon: MoveRight, sub: arrowShows(row.kind === "belt" ? "belt" : "move").map(({ id, label }) => ({ id, label, on: (arrows[row.id] ?? "auto") === id })), onSub: (id: string) => onArrows(withArrow(arrows, row.id, id as ArrowShow | "auto")) }]
        : []),
    ];
  };
  // Another proposal's cycle leaves nothing chosen; an edit keeps the step chosen.
  const [proposalWas, setProposalWas] = useState(saved.fromProposal);
  if (proposalWas !== saved.fromProposal) {
    setProposalWas(saved.fromProposal);
    setSelected(null);
  }
  // Another cycle leaves nothing chosen either, and starts at its beginning.
  const [cycleWas, setCycleWas] = useState(state.open);
  if (cycleWas !== state.open) {
    setCycleWas(state.open);
    setSelected(null);
  }
  const fromStart = useEffectEvent(() => player.seek(0));
  const cycleSeen = useRef(state.open);
  useEffect(() => {
    if (cycleSeen.current !== state.open) fromStart();
    cycleSeen.current = state.open;
  }, [state.open]);
  // A click beside the machine leaves no step chosen. The stage clears the marks itself.
  const [clearsSeen, setClearsSeen] = useState(clears);
  if (clearsSeen !== clears) {
    setClearsSeen(clears);
    setSelected(null);
  }
  const { chosenShot } = camera;
  // Steps and shots share one choice: a shot you choose, or a new one, leaves no step chosen.
  const chosenShotId = chosenShot?.id;
  const [shotWas, setShotWas] = useState(chosenShotId);
  if (shotWas !== chosenShotId) {
    setShotWas(chosenShotId);
    if (chosenShotId) setSelected(null);
  }
  /** A shot you choose, or a new one, takes the details panel, as a step does. One that a change of Kinora's opens by itself leaves the panels as they are: you may be in the chat, which can stand in the same place. */
  const shotOpened = useEffectEvent(() => {
    onMark([]);
    if (!camera.waiting) onOpenCard?.();
  });
  useEffect(() => {
    if (chosenShotId) shotOpened();
  }, [chosenShotId]);
  const chosen = chosenShot ? undefined : saved.steps.find((step) => step.id === selected);
  const chosenId = chosen?.id ?? null;
  useEffect(() => onChosen?.(chosenId), [chosenId, onChosen]);
  useEffect(() => () => onMark([]), [onMark]);
  // The chosen move's arrow follows its edits: a new stroke, a new place before it, or a new start.
  const arrow = chosen?.do === "move" ? `${chosen.group}|${moveFrom(saved, base.times, chosen.id)}|${chosen.to}|${base.times.get(chosen.id)!.start}` : null;
  useEffect(() => {
    if (!arrow) return onArrow(null);
    const [group, from, to, at] = arrow.split("|");
    onArrow({ group, from: Number(from), to: Number(to), at: Number(at) });
  }, [arrow, onArrow]);
  useEffect(() => () => onArrow(null), [onArrow]);

  // Accepted parts turn see-through while their step plays, so its move shows; solid again after it,
  // or when the dock goes. Meanwhile they stand in for what the chat looks through, which shows again after.
  useGlass(view, saved.steps.filter((step) => player.phase.running.has(step.id) && step.seeThrough?.accepted).flatMap((step) => step.seeThrough!.parts));

  // Kinora's cursor acts out each change on the timeline, one after another; steps it chose or a part it plays show at once.
  const still = useReducedMotion();
  const acts = kinora?.acts ?? NO_ACTS;
  const actsNow = useRef(acts);
  const handled = useRef(acts.length);
  const busy = useRef(false);
  /** Stops the change the cursor acts out now. */
  const gestureStop = useRef<AbortController | null>(null);
  /** Acts out one step's change: the cursor glides to its bar, then drags it to its new start or pulls its edge, while the 3D view follows. */
  const gesture = useEffectEvent(async ({ id, before, after }: ChangedStep, signal: AbortSignal) => {
    const now = saved;
    const from = before ?? (after && { ...after, time: NUDGE });
    const to = after ?? (before && { ...before, time: NUDGE });
    if (!from || !to) return;
    const fromTiming = timingOf(withStep(now, id, from).steps);
    const toTiming = timingOf(withStep(now, id, to).steps);
    const was = fromTiming.times.get(id);
    const will = toTiming.times.get(id);
    if (!was || !will) return;
    const moves = Math.abs(was.start - will.start) > 1e-6;
    setHeld(Math.max(fromTiming.cycle, toTiming.cycle));
    setActing(from);
    setCursor({ step: id, grip: moves || !before ? "start" : "end", held: false });
    await pause(CURSOR_GLIDE_S * 1000 + 50, signal);
    if (signal.aborted) return;
    setCursor({ step: id, grip: moves || !before ? "start" : "end", held: true });
    const run = animate(0, 1, {
      duration: GESTURE_S,
      ease: [0.4, 0, 0.2, 1],
      onUpdate: (t) => {
        const step = between(from, to, t, [was.start, will.start]);
        setActing(step);
        // The 3D view follows: the step plays as far as the cursor got.
        player.seek(was.start + (will.start - was.start) * t + step.time * t);
      },
    });
    await until(run, signal, () => run.stop());
    await pause(150, signal);
  });
  const playAct = useEffectEvent(async (act: KinoraAct) => {
    // What Kinora does in another cycle than the one that is open has no bars here.
    if ((act.cycle ?? FIRST_CYCLE) !== state.open) return;
    if (act.kind === "show") {
      const step = saved.steps.find((found) => found.id === act.show.steps?.[0]);
      if (step) show(step);
      if (act.show.from !== undefined) {
        player.seek(act.show.from);
        player.play({ ...player.settings, loop: false }, act.show.to);
      }
      return;
    }
    if (act.kind !== "gesture" || still || list || shut) return;
    const stop = new AbortController();
    gestureStop.current = stop;
    // A click or Escape skips the cursor, and whatever else it was about to act out.
    const skip = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event instanceof KeyboardEvent) event.preventDefault();
      stop.abort();
      handled.current = actsNow.current.length;
    };
    window.addEventListener("keydown", skip, { capture: true });
    window.addEventListener("pointerdown", skip, { capture: true });
    setKinoraActing(true);
    const finish = () => {
      window.removeEventListener("keydown", skip, { capture: true });
      window.removeEventListener("pointerdown", skip, { capture: true });
      setKinoraActing(false);
      gestureStop.current = null;
      setActing(null);
      setCursor(null);
      setHeld(0);
    };
    const runSteps = async () => {
      for (const changed of act.steps.slice(0, MOST_GESTURES)) {
        if (stop.signal.aborted) break;
        await gesture(changed, stop.signal);
      }
    };
    await runSteps().finally(finish);
  });
  useEffect(() => {
    actsNow.current = acts;
    if (busy.current) return;
    busy.current = true;
    void (async () => {
      while (handled.current < actsNow.current.length) {
        const next = actsNow.current[handled.current]!;
        handled.current += 1;
        await playAct(next);
      }
      busy.current = false;
    })();
  }, [acts]);
  // Leaving the page stops the cursor, and whatever else it was about to act out.
  useEffect(
    () => () => {
      handled.current = actsNow.current.length;
      gestureStop.current?.abort();
    },
    [],
  );

  useShortcut("splitShot", camera.split, shotsChange);
  // Home goes to the start of the cycle, as in a video editor.
  useShortcut("cycleStart", () => player.seek(0));
  useShortcut("play", player.toggle);
  useWindowKeys((event) => {
    // A control that took the key itself, such as a choice on the step's card, keeps it.
    if (event.defaultPrevented || touring || typing(event.target) || menuOpen() || event.metaKey || event.ctrlKey || event.altKey) return;
    const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (shotsChange && pressShot(event, camera)) return event.preventDefault();
    if (event.shiftKey && way && chosen && canChange) changeStep({ ...chosen, start: nudged(chosen.start, way * NUDGE), by: "you" });
    else if (event.shiftKey) return;
    else if (event.key === "Escape" && chosen) close();
    else if ((event.key === "Delete" || event.key === "Backspace") && chosen && canChange) remove(chosen);
    else if (event.key === "ArrowRight") player.goBeside(1);
    else if (event.key === "ArrowLeft") player.goBeside(-1);
    else return;
    event.preventDefault();
  });

  const root = useRef<HTMLElement>(null);
  // The height it glides to is told at once, not each frame of the glide. A phone's dock is as tall as its list.
  useEffect(() => {
    if (!phone) return onHeight(shut ? BAR + strip : height);
    const box = root.current!;
    const watch = new ResizeObserver(() => onHeight(box.offsetHeight));
    watch.observe(box);
    return () => watch.disconnect();
  }, [phone, shut, height, strip, onHeight]);
  useEffect(() => () => onHeight(0), [onHeight]);
  const clock = useRef<HTMLSpanElement>(null);
  const { onFrame } = player;
  useEffect(() => onFrame((seconds) => clock.current && (clock.current.textContent = fixed(seconds, 2))), [onFrame]);

  const { playing, settings, change } = player;
  const chosenAt = chosen && timing.times.get(chosen.id);
  /** What the bar says while nothing plays: the chosen step or shot in a few pieces, its name first, or else one sentence. */
  const note =
    chosen && chosenAt
      ? [words.nameOf(ownerOf(chosen)), words.label(chosen, chosen.do === "move" ? moveFrom(saved, base.times, chosen.id) : undefined), timeWords(chosenAt)]
      : (cameraRow.foot ?? (shut ? [] : [t(list ? "timeline.dock.hint" : "timeline.dock.hintZoom")]));
  /** The timeline as you see it, with its zoom, its lines and the critical path, and not the list of steps or only the bar. */
  const charted = !phone && !shut && !list;
  return (
    <section
      ref={root}
      aria-label={t("timeline.dock.name")}
      data-flush={flush || undefined}
      data-side={flush ? "bottom" : undefined}
      data-shut={shut || undefined}
      data-playing={playing || undefined}
      style={phone ? undefined : ({ height: shut && !flush ? BAR + strip : height, "--tl-rest": `${BAR + strip}px` } as CSSProperties)}
      className={cn("tl-dock pointer-events-auto relative flex flex-col p-0", flush ? "panel-ground on-stage" : "menu overflow-hidden", phone && !shut && "max-h-[45dvh]")}
    >
      {!phone && !shut && <div {...edge} className={cn("pull-edge focus-ring absolute z-10 h-2", flush ? "inset-x-0 -top-1 [--line:50%]" : "inset-x-3 top-0 [--line:0px]")} />}
      <div className="@container/bar flex h-10 shrink-0 items-center gap-0.5 px-1.5 text-(length:--fs-row)">
        {!phone && (
          <Tool label={t("timeline.dock.toStart")} shortcut="cycleStart" render={<Button variant="quiet" size="icon-sm" onClick={() => player.seek(0)} />}>
            <SkipBack />
          </Tool>
        )}
        <Tool label={t(playing ? "common.pause" : "common.play")} shortcut="play" render={<Button data-guide="play" variant="quiet" size="icon-sm" disabled={timing.cycle === 0} onClick={player.toggle} />}>
          {playing ? <Pause /> : <Play />}
        </Tool>
        <Tool label={t("timeline.dock.nextStep")} render={<Button variant="quiet" size="icon-sm" disabled={order.length === 0} onClick={player.nextStep} />}>
          <StepForward />
        </Tool>
        {!phone && (
          <>
            <Split />
            <Tool label={t("timeline.dock.loop")} render={<Button variant="quiet" size="icon-sm" aria-pressed={settings.loop} onClick={() => change({ loop: !settings.loop })} />}>
              <Repeat />
            </Tool>
            <Tool label={t("timeline.dock.pauseEach")} render={<Button variant="quiet" size="icon-sm" aria-pressed={settings.pauseEach} onClick={() => change({ pauseEach: !settings.pauseEach })} />}>
              <CirclePause />
            </Tool>
            <SpeedMenu speed={settings.speed} onChange={(speed) => change({ speed })} />
            <Split />
          </>
        )}
        <span className="px-1.5 whitespace-nowrap text-muted-foreground tabular-nums" aria-label={t("timeline.dock.time")}>
          {drawn("timeline.dock.clock", {
            now: (
              <span ref={clock} className="font-semibold text-foreground">
                {fixed(0, 2)}
              </span>
            ),
            cycle: round(timing.cycle),
          })}
        </span>
        {!phone && <Split />}
        {!phone && <Segmented size="sm" label={t("timeline.dock.view")} value={camera.mode} onChange={camera.setMode} onAgain={() => camera.setMode(camera.mode)} choices={views()} className="mx-1 shrink-0 *:px-2 *:text-(length:--fs-row)" />}
        <div className="@container/note min-w-0 flex-1 px-1.5 text-(length:--fs-note) text-muted-foreground @max-[1060px]/bar:invisible">
          {/* Gone where only its first letters would fit. */}
          <p data-says={phone || playing ? undefined : note.join(" · ")} className="truncate @max-[72px]/note:invisible">
            {phone ? null : playing ? (
              <span data-on="" className="flex items-center gap-2 text-foreground tabular-nums">
                <Wave />
                {player.phase.running.size === 0 ? t("timeline.dock.waiting") : t("timeline.dock.moving", { count: player.phase.running.size })}
              </span>
            ) : (
              <span className="tabular-nums">
                {note.map((piece, at) => (
                  <Fragment key={at}>
                    {at > 0 && " · "}
                    <span className={cn(at === 0 && note.length > 1 && "font-medium text-foreground")}>{piece}</span>
                  </Fragment>
                ))}
              </span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {(state.draft || changing) && (
            <Tag className="whitespace-nowrap max-md:hidden">
              {t(state.draft ? "timeline.dock.draft" : "timeline.dock.change")} · {state.draft ? t("counts.steps", { count: saved.steps.length }) : changing}
            </Tag>
          )}
          {state.draft && canEdit && (
            <Tooltip>
              <TooltipTrigger render={<Button data-guide="accept" size="sm" className="mx-1" onClick={state.accept} />}>{t("timeline.dock.acceptAll")}</TooltipTrigger>
              <TooltipContent side="top">{t("timeline.dock.acceptAllHint")}</TooltipContent>
            </Tooltip>
          )}
          {charted && (
            <>
              <Tool label={chainOn ? t("timeline.dock.decide", { count: timing.chain.length }) : t("timeline.dock.criticalPathHint")} render={<Button variant="quiet" size="sm" aria-label={t("timeline.dock.criticalPath")} aria-pressed={chainOn} onClick={() => keepChain(chainOn ? "off" : "on")} className="text-(length:--fs-row) @max-[1120px]/bar:w-7 @max-[1120px]/bar:px-0 @max-[1120px]/bar:has-[>svg:first-child]:pl-0" />}>
                <TrendingUp className="size-3.5" />
                <span className="@max-[1120px]/bar:hidden">{t("timeline.dock.criticalPath")}</span>
              </Tool>
              <Tool label={t("timeline.dock.lines")} render={<Button variant="quiet" size="icon-sm" aria-pressed={linksOn} onClick={() => keepLinks(linksOn ? "off" : "on")} className="@max-[960px]/bar:hidden" />}>
                <Spline />
              </Tool>
              <Split />
            </>
          )}
          <CycleTime cycle={timing.cycle} target={saved.target} onTarget={canChange ? (target) => state.change([{ change: "target", target }]) : undefined} foot={several || !builds ? undefined : (close) => <NewCycleRow {...adds} onPicked={close} />} />
          {!phone && !shut && (
            <Segmented
              size="sm"
              label={t("timeline.dock.showAs")}
              className="mx-1"
              value={list ? "steps" : "timeline"}
              onChange={(next) => keepList(next)}
              choices={[
                { value: "timeline", label: t("timeline.dock.timeline") },
                { value: "steps", label: t("timeline.dock.steps") },
              ]}
            />
          )}
          {/* The zoom buttons: the timeline itself knows its scale. */}
          <span ref={setTools} className="flex items-center gap-0.5 empty:hidden" />
          {!phone && <Split />}
          <Tool label={t(shut ? "timeline.dock.unfold" : "timeline.dock.fold")} render={<Button variant="quiet" size="icon-sm" aria-expanded={!shut} onClick={() => keepShut(shut ? "open" : "shut")} />}>
            <ChevronDown className={cn("transition-transform duration-[420ms] ease-(--ease-fluid) motion-reduce:transition-none", shut && "rotate-180")} />
          </Tool>
        </div>
      </div>
      {/* On a computer the cycle stays under a folded dock, cut off by it, so folding only glides its height. */}
      {(!phone || !shut) && (
        <div inert={shut} style={phone ? undefined : { height: height - BAR - strip }} className={cn("flow flex min-h-0 shrink-0 flex-col", phone ? "flex-1" : flush && "overflow-hidden", shut && "invisible opacity-0")}>
        {list ? (
          <StepList motion={saved} order={order} timing={timing} phase={player.phase} playing={playing} words={words} selected={selected} onSelect={choose} phone={phone} />
        ) : (
          <TimelineChart
            motion={motion}
            timing={timing}
            sections={sections}
            hues={hues}
            phase={player.phase}
            player={player}
            words={words}
            selected={selected}
            onSelect={choose}
            folded={folded}
            onFold={fold}
            find={find}
            onFind={setFind}
            count={count}
            names={names}
            tools={shut ? null : tools}
            base={base}
            onDrag={
              canChange
                ? (step, done) => {
                    if (done) {
                      if (dragFrame.current !== null) {
                        cancelAnimationFrame(dragFrame.current);
                        dragFrame.current = null;
                      }
                      dragPending.current = null;
                      setPreview(null);
                      changeStep(step);
                      return;
                    }
                    dragPending.current = { step, on: saved };
                    if (dragFrame.current === null) {
                      dragFrame.current = requestAnimationFrame(() => {
                        dragFrame.current = null;
                        if (dragPending.current) setPreview(dragPending.current);
                      });
                    }
                  }
                : undefined
            }
            onApprove={state.canApprove ? approveRow : undefined}
            onMenu={(on, at) => setMenu({ on, at })}
            onAdd={canChange ? add : undefined}
            held={places.held}
            ghost={ghost}
            cursor={cursor}
            least={Math.max(held, ghost ? realTiming.cycle : 0)}
            chainOn={chainOn}
            linksOn={linksOn}
            idle={shut}
            camera={cameraRow}
          />
        )}
        </div>
      )}
      {several && <CycleStrip {...adds} canEdit={builds} names={phone ? null : (names ?? NAMES)} className={cn("flow", !phone && "absolute inset-x-0 bottom-0")} style={shut && flush && !phone ? { transform: `translateY(${BAR + strip - height}px)` } : undefined} />}
      <PartMenu anchor={menu?.at ?? null} title={menu ? ("step" in menu.on ? words.what(menu.on.step) : menu.on.row.name) : undefined} entries={menu ? menuOf(menu.on) : []} onClose={() => setMenu(null)} />
      {cardPlace &&
        createPortal(
          <PanelProvider value={cardPanel}>
            <AnimatePresence>
              {chosen && !phone && (
                <StepCard
                  key="step"
                  motion={saved}
                  timing={base}
                  step={chosen}
                  words={words}
                  onChange={canChange ? changeStep : undefined}
                  onFound={canChange ? changeFound : undefined}
                  onChoose={choose}
                  onFrame={player.onFrame}
                  onGlass={canChange ? (glass) => changeGlass(chosen, glass) : undefined}
                  onApprove={state.canApprove && !kinora?.ghost ? (on) => state.approve([chosen.id], on) : undefined}
                  onDelete={canChange ? () => remove(chosen) : undefined}
                  onAsk={canEdit ? onAsk : undefined}
                  onClose={close}
                  readOnlyWhy={canChange ? undefined : kinora?.ghost ? t("timeline.locked.answerFirst") : state.draft ? t(canEdit ? "timeline.locked.acceptFirst" : "timeline.locked.builderAccepts") : (viewingWhy ?? t("timeline.locked.motion"))}
                />
              )}
              {chosenShot && !phone && (
                <ShotCard
                  key="shot"
                  camera={camera}
                  showcase={showcase}
                  shot={chosenShot}
                  film={film}
                  onFindHidden={onFindHidden && (() => onFindHidden(chosenShot.id))}
                  selected={part}
                  readOnlyWhy={canEdit ? viewingWhy : (viewingWhy ?? t("timeline.locked.camera"))}
                  onAsk={canEdit && !viewingWhy ? () => onAsk([{ shot: chosenShot.id, words: t("timeline.camera.shot", { n: camera.chosenAt + 1, title: chosenShot.title }) }]) : undefined}
                  onPlay={() => camera.playShot(speedOf(player.settings))}
                  onClose={() => camera.choose(null)}
                />
              )}
            </AnimatePresence>
          </PanelProvider>,
          cardPlace,
        )}
    </section>
  );
}

/** The thin line between two groups of the bar's buttons. */
function Split() {
  return <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />;
}
