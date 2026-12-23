"use client";

import { applyChanges, type ArrowChoices, type ArrowShow, type Belt, type ChangedStep, type ChosenShot, type ChosenStep, type DrawnBox, type Group, type MotionFile, type MotionStep, moveFrom, ownerOf, placesOf, type StepSeeThrough, timing as timingOf } from "@kinemate/schema";
import { type MoveArrow, type PreviewHandle, useGlass } from "@kinemate/viewer";
import { cn } from "cn";
import { ChevronDown, CirclePause, Pause, Play, Repeat, SkipBack, StepForward, TrendingUp } from "lucide-react";
import { animate, AnimatePresence, useReducedMotion } from "motion/react";
import { type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AGENT } from "@/lib/agent";
import { type MenuEntry, PartMenu } from "@/components/model/part-menu";
import { menuOpen, Tool, typing } from "@/components/model/stage-tools";
import { SearchField } from "@/components/search-field";
import { Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { useShortcut } from "@/lib/shortcuts";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useKept } from "@/hooks/use-kept";
import { useKeptWidth } from "@/hooks/use-kept-width";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { GLIDE } from "@/lib/glide";
import { countOf } from "@/lib/run-text";
import { without } from "@/lib/without";
import { ShotCard } from "@/components/tour/shot-card";
import type { CameraLine } from "@/components/tour/use-camera-line";
import type { Showcase } from "@/components/tour/use-showcase";
import { SideCard } from "@/components/model/side-card";
import { pressShot, useCameraRow } from "./camera-row";
import { type Cursor, type Ghost, TimelineChart } from "./chart";
import type { KinoraAct } from "../kinora-act";
import type { MotionState } from "../use-motion";
import { CURSOR_GLIDE_S, setKinoraActing } from "./kinora-cursor";
import { CycleTime } from "./cycle-time";
import { approvedOf } from "./approve-check";
import { newStep, NUDGE, nudged, removal, type Row, sectionsOf, stepOrder } from "./layout";
import { StepCard } from "./step-card";
import { StepList } from "./step-list";
import { speedOf, useFilmPlayer } from "./use-film-player";
import { SPEEDS, usePlayer } from "./use-player";
import { round, wordsFor } from "./words";

/** How tall the open dock may be, in pixels. */
const HEIGHT = { least: 132, start: 264, most: 560 };
/** How tall its bar is, which is all that shows of a folded dock. */
const BAR = 44;

type Props = {
  view: RefObject<PreviewHandle | null>;
  /** The motion that plays, a draft or saved, and the one path to change it. Shows only with a motion. */
  state: MotionState;
  /** Whether this window builds: it accepts a draft and changes the motion. */
  canEdit: boolean;
  /** Why nobody changes this timeline, the builder neither, such as while it plays a saved version. */
  viewingWhy?: string;
  /** Where the chosen step's card goes, on the stage's right. */
  cardPlace: HTMLElement | null;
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
const ARROW_SHOWS: Record<"belt" | "move", { id: ArrowShow | "auto"; label: string }[]> = {
  belt: [
    { id: "auto", label: "Always" },
    { id: "stops", label: "Stops" },
    { id: "never", label: "Never" },
  ],
  move: [
    { id: "auto", label: "Auto" },
    { id: "always", label: "Always" },
    { id: "never", label: "Never" },
  ],
};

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
const VIEWS = [
  { value: "camera", label: "Camera view" },
  { value: "free", label: "Free view" },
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
 * the arrow keys go to the step before or after, anywhere on the page but in a text field.
 */
export function TimelineDock({ view, state, canEdit, viewingWhy, cardPlace, middles, boxes, onAsk, onAskTour, showcase, camera, part, clears, onMark, onArrow, arrows, onArrows, onTrying, phone, onHeight, kinora }: Props) {
  /** The motion as it plays: Kinora's change as a preview while its card waits, or the motion itself. */
  const saved = kinora?.ghost ?? state.motion!;
  /** You change the motion only while no change of Kinora's waits: Accept or Reject it first. */
  const canChange = state.canChange && !kinora?.ghost;
  const base = useMemo(() => timingOf(saved.steps), [saved]);
  /** The step as you drag its bar, shown on the timeline before it is saved, and the motion you drag it on. */
  const [preview, setPreview] = useState<{ step: MotionStep; on: MotionFile } | null>(null);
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
  const changing = camera.waiting ? countOf(camera.waiting.length, "shot") : pending ? countOf(pending.length, "step") : null;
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
  const changeGlass = (step: MotionStep, glass: StepSeeThrough | null) => state.change([{ change: "step", step: { ...without(step, "seeThrough"), ...(glass && { seeThrough: glass }) } }], true, true);
  const [find, setFind] = useState("");
  const sections = useMemo(() => {
    const all = sectionsOf(motion, timing.times, middles);
    const text = find.trim().toLowerCase();
    if (!text) return all;
    const parts = new Map([...motion.belts, ...motion.groups].map((thing) => [thing.id, thing.parts]));
    const fits = (id: string, name: string) => name.toLowerCase().includes(text) || (parts.get(id) ?? []).some((path) => path.toLowerCase().includes(text));
    return all.map((section) => ({ ...section, rows: section.rows.filter((row) => fits(row.id, row.name)) })).filter((section) => section.rows.length > 0);
  }, [motion, timing, middles, find]);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [shutKept, keepShut] = useKept("km-timeline");
  const shut = shutKept === "shut";
  const [listKept, keepList] = useKept("km-timeline-view");
  const list = phone || listKept === "steps";
  const [chainKept, keepChain] = useKept("km-timeline-chain");
  const chainOn = chainKept === "on";
  const [height, setHeight] = useKeptWidth("km-timeline-height", HEIGHT);
  const { dragging, edge } = useResizeEdge({ label: "Resize the timeline", side: "top", width: height, least: HEIGHT.least, most: HEIGHT.most, onWidth: setHeight, onReset: () => setHeight(HEIGHT.start) });

  /** Chooses a step, in place of a shot, and gives the stage back to you. */
  const choose = (step: MotionStep) => {
    camera.choose(null);
    camera.setMode("free");
    setSelected(step.id);
    onMark(partsOf(ownerOf(step)));
    player.seek(base.times.get(step.id)!.start);
  };
  const close = () => {
    setSelected(null);
    onMark([]);
  };
  const cameraRow = useCameraRow({ camera, showcase, canEdit: canEdit && !viewingWhy, selected: part, onOpen: camera.open, onPlay: () => camera.clock.play(speedOf(player.settings)), onPause: () => player.playing && player.toggle(), onAsk: onAskTour });
  /** Adds a step on `row` at `seconds`, or at the playhead, and opens its card. */
  const add = (row: Row, seconds = player.now()) => {
    const step = newStep(saved, base.times, row, seconds, places.thing(row.id, seconds)?.on);
    if (!state.change([{ change: "add", step }])) return;
    camera.choose(null);
    camera.setMode("free");
    setSelected(step.id);
    onMark(partsOf(row.id));
  };
  /** Takes a step away. Steps that waited for it keep their place in time, waiting for another. Undo brings it back. */
  const remove = (step: MotionStep) => {
    if (state.change(removal(saved.steps, base.times, step.id))) close();
  };
  /** Approves a row's steps, or takes their approval away once all of them are approved. */
  const approveRow = (row: Row) => state.approve(row.steps.map((step) => step.id), approvedOf(row.steps) !== "all");
  // A right-click on a step or a row opens its menu. Each line is something its card or row does too.
  const [menu, setMenu] = useState<{ on: { step: MotionStep } | { row: Row }; at: { x: number; y: number } } | null>(null);
  const asking = (steps: readonly MotionStep[]) => onAsk(steps.map((step) => ({ id: step.id, words: `${words.nameOf(ownerOf(step))}: ${words.what(step)}` })));
  const menuOf = (on: { step: MotionStep } | { row: Row }): MenuEntry[] => {
    const approves = state.canApprove && !kinora?.ghost;
    if ("step" in on) {
      const { step } = on;
      return [
        { label: "Open the step", onClick: () => choose(step) },
        ...(canEdit ? [{ label: `Chat with ${AGENT}`, onClick: () => asking([step]) }] : []),
        ...(approves ? [{ label: step.approved ? "Take the approval away" : "Approve", onClick: () => state.approve([step.id], !step.approved) }] : []),
      ];
    }
    const { row } = on;
    return [
      { label: "Show its parts", onClick: () => onMark(partsOf(row.id)) },
      ...(canChange ? [{ label: "Add a step here", onClick: () => add(row) }] : []),
      ...(shotsChange && row.kind !== "belt" ? [{ label: "Follow in a new shot", onClick: () => camera.filmThing({ id: row.id, name: row.name }, true) }] : []),
      ...(canEdit && row.steps.length > 0 ? [{ label: `Chat with ${AGENT} about it`, onClick: () => asking(row.steps) }] : []),
      ...(approves && row.steps.length > 0 ? [{ label: approvedOf(row.steps) === "all" ? "Take the approvals away" : "Approve all its steps", onClick: () => approveRow(row) }] : []),
      ...(onArrows && row.kind !== "carried"
        ? [{ label: "Arrow", sub: ARROW_SHOWS[row.kind === "belt" ? "belt" : "move"].map(({ id, label }) => ({ id, label, on: (arrows[row.id] ?? "auto") === id })), onSub: (id: string) => onArrows(withArrow(arrows, row.id, id as ArrowShow | "auto")) }]
        : []),
    ];
  };
  // Another proposal's cycle leaves nothing chosen; an edit keeps the step chosen.
  const [proposalWas, setProposalWas] = useState(saved.fromProposal);
  if (proposalWas !== saved.fromProposal) {
    setProposalWas(saved.fromProposal);
    setSelected(null);
  }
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
  useEffect(() => {
    if (chosenShotId) onMark([]);
  }, [chosenShotId, onMark]);
  const cardShot = camera.carded ? chosenShot : null;
  const chosen = chosenShot ? undefined : saved.steps.find((step) => step.id === selected);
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
  const playAct = useEffectEvent(async (act: KinoraAct) => {
    if (act.kind === "show") {
      const step = saved.steps.find((found) => found.id === act.show.steps?.[0]);
      if (step) choose(step);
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
    try {
      for (const changed of act.steps.slice(0, MOST_GESTURES)) {
        if (stop.signal.aborted) break;
        await gesture(changed, stop.signal);
      }
    } finally {
      window.removeEventListener("keydown", skip, { capture: true });
      window.removeEventListener("pointerdown", skip, { capture: true });
      setKinoraActing(false);
      gestureStop.current = null;
      setActing(null);
      setCursor(null);
      setHeld(0);
    }
  });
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
  useEffect(() => {
    actsNow.current = acts;
    if (busy.current) return;
    busy.current = true;
    void (async () => {
      while (handled.current < actsNow.current.length) await playAct(actsNow.current[handled.current++]!);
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

  /** While the tour plays on the whole stage, the keys are the tour's. */
  const touring = showcase.player.state !== null;
  /** Whether you change the tour's shots here: without a step there is no cycle to film, and a change of Kinora's that waits is answered first. */
  const shotsChange = canEdit && !viewingWhy && !phone && !touring && timing.cycle > 0 && !camera.waiting;
  useShortcut("splitShot", camera.split, shotsChange);
  // Home goes to the start of the cycle, as in a video editor.
  useShortcut("cycleStart", () => player.seek(0));
  useShortcut("play", player.toggle);
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (touring || typing(event.target) || menuOpen() || event.metaKey || event.ctrlKey || event.altKey) return;
    const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (shotsChange && pressShot(event, camera)) return event.preventDefault();
    if (event.shiftKey && way && chosen && canChange) changeStep({ ...chosen, start: nudged(chosen.start, way * NUDGE), by: "you" });
    else if (event.shiftKey) return;
    else if ((event.key === "Delete" || event.key === "Backspace") && chosen && canChange) remove(chosen);
    else if (event.key === "ArrowRight") player.goBeside(1);
    else if (event.key === "ArrowLeft") player.goBeside(-1);
    else return;
    event.preventDefault();
  });
  useEffect(() => {
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);

  const root = useRef<HTMLElement>(null);
  // The height it glides to is told at once, not each frame of the glide. A phone's dock is as tall as its list.
  useEffect(() => {
    if (!phone) return onHeight(shut ? BAR : height);
    const box = root.current!;
    const watch = new ResizeObserver(() => onHeight(box.offsetHeight));
    watch.observe(box);
    return () => watch.disconnect();
  }, [phone, shut, height, onHeight]);
  useEffect(() => () => onHeight(0), [onHeight]);
  const clock = useRef<HTMLSpanElement>(null);
  const { onFrame } = player;
  useEffect(() => onFrame((seconds) => clock.current && (clock.current.textContent = seconds.toFixed(2))), [onFrame]);

  const { playing, settings, change } = player;
  return (
    <section
      ref={root}
      aria-label="Timeline"
      style={phone ? undefined : { height: shut ? BAR : height }}
      className={cn("menu pointer-events-auto relative flex flex-col overflow-hidden p-0", phone ? !shut && "max-h-[45dvh]" : !dragging && ["transition-[height]", GLIDE], dragging && "select-none")}
    >
      {!phone && !shut && <div {...edge} className="focus-ring absolute inset-x-3 top-0 z-10 h-2 cursor-row-resize touch-none" />}
      <div className="flex h-11 shrink-0 items-center gap-1 px-1.5">
        {!phone && (
          <Tool label="To the start" shortcut="cycleStart" render={<Button variant="quiet" size="icon-sm" onClick={() => player.seek(0)} />}>
            <SkipBack />
          </Tool>
        )}
        <Tool label={playing ? "Pause" : "Play"} shortcut="play" render={<Button variant="quiet" size="icon-sm" disabled={timing.cycle === 0} onClick={player.toggle} />}>
          {playing ? <Pause /> : <Play />}
        </Tool>
        {!phone && (
          <>
            <Tool label="Go round again" render={<Button variant="quiet" size="icon-sm" aria-pressed={settings.loop} onClick={() => change({ loop: !settings.loop })} />}>
              <Repeat />
            </Tool>
            <Segmented size="sm" label="Speed" value={settings.speed} onChange={(speed) => change({ speed })} choices={SPEEDS.map((value) => ({ value, label: `${value}×` }))} />
          </>
        )}
        <span className="px-1.5 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums" aria-label="Time in the cycle">
          <span ref={clock} className="text-foreground">
            0.00
          </span>{" "}
          / {round(timing.cycle)} s
        </span>
        <Tool label="Next step" render={<Button variant="quiet" size="icon-sm" disabled={order.length === 0} onClick={player.nextStep} />}>
          <StepForward />
        </Tool>
        {!phone && (
          <Tool label="Pause after each step" render={<Button variant="quiet" size="icon-sm" aria-pressed={settings.pauseEach} onClick={() => change({ pauseEach: !settings.pauseEach })} />}>
            <CirclePause />
          </Tool>
        )}
        {!phone && camera.shots.length > 0 && (
          <>
            <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
            <Segmented size="sm" label="What the stage shows" value={camera.mode} onChange={camera.setMode} choices={VIEWS} className="shrink-0" />
          </>
        )}
        <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
          {!phone && !shut && !list && (
            <>
              <Button variant="quiet" size="sm" aria-label="Critical path" aria-pressed={chainOn} title="Show the steps that decide the cycle time" onClick={() => keepChain(chainOn ? "off" : "on")} className={changing ? "@max-[1330px]/stage:hidden" : "@max-[1160px]/stage:hidden"}>
                <TrendingUp />
                {!changing && <span className="@max-[1240px]/stage:hidden">Critical path</span>}
              </Button>
              <span aria-hidden className={cn("mx-1 h-4 w-px shrink-0 bg-border", changing ? "@max-[1330px]/stage:hidden" : "@max-[1160px]/stage:hidden")} />
            </>
          )}
          {(state.draft || changing) && (
            <Tag className={cn("whitespace-nowrap max-md:hidden", changing && "@max-[1120px]/stage:hidden")}>
              {AGENT}&rsquo;s {state.draft ? `draft · ${countOf(saved.steps.length, "step")}` : `change · ${changing}`}
            </Tag>
          )}
          {state.draft && canEdit && (
            <Tooltip>
              <TooltipTrigger render={<Button size="sm" disabled={state.accepting} onClick={() => void state.accept()} />}>Accept all</TooltipTrigger>
              <TooltipContent side="top">Save everything {AGENT} found</TooltipContent>
            </Tooltip>
          )}
          {!phone && <SearchField label="Find a part" value={find} onChange={setFind} className={cn("w-40", changing ? "@max-[1285px]/stage:hidden" : "@max-[1110px]/stage:hidden")} />}
          <CycleTime cycle={timing.cycle} target={saved.target} onTarget={canChange ? (target) => state.change([{ change: "target", target }]) : undefined} />
          {!phone && !shut && (
            <Segmented
              size="sm"
              label="Show the cycle as"
              value={list ? "steps" : "timeline"}
              onChange={(next) => keepList(next)}
              choices={[
                { value: "timeline", label: "Timeline" },
                { value: "steps", label: "Steps" },
              ]}
            />
          )}
          <Tool label={shut ? "Unfold the timeline" : "Fold the timeline"} render={<Button variant="quiet" size="icon-sm" aria-expanded={!shut} onClick={() => keepShut(shut ? "open" : "shut")} />}>
            <ChevronDown className={cn("transition-transform", GLIDE, shut && "rotate-180")} />
          </Tool>
        </div>
      </div>
      {/* On a computer the cycle stays under a folded dock, cut off by it, so folding only glides its height. */}
      {(!phone || !shut) && (
        <div inert={shut} style={phone ? undefined : { height: height - BAR }} className={cn("flex min-h-0 shrink-0 flex-col transition-opacity", GLIDE, phone && "flex-1", shut && "opacity-0")}>
        {list ? (
          <StepList order={order} timing={timing} phase={player.phase} words={words} selected={selected} onSelect={choose} />
        ) : (
          <TimelineChart
            motion={motion}
            timing={timing}
            sections={sections}
            phase={player.phase}
            player={player}
            words={words}
            selected={selected}
            onSelect={choose}
            folded={folded}
            base={base}
            onDrag={
              canChange
                ? (step, done) => {
                    setPreview(done ? null : { step, on: saved });
                    if (done) changeStep(step);
                  }
                : undefined
            }
            onFold={(name) => setFolded((now) => new Set(now.has(name) ? [...now].filter((other) => other !== name) : [...now, name]))}
            onApprove={state.canApprove ? approveRow : undefined}
            onMenu={(on, at) => setMenu({ on, at })}
            onAdd={canChange ? add : undefined}
            held={places.held}
            ghost={ghost}
            cursor={cursor}
            least={Math.max(held, ghost ? realTiming.cycle : 0)}
            chainOn={chainOn}
            camera={cameraRow}
          />
        )}
        </div>
      )}
      <PartMenu anchor={menu?.at ?? null} title={menu ? ("step" in menu.on ? `${words.nameOf(ownerOf(menu.on.step))} · ${words.what(menu.on.step)}` : menu.on.row.name) : undefined} entries={menu ? menuOf(menu.on) : []} onClose={() => setMenu(null)} />
      {cardPlace &&
        createPortal(
          <AnimatePresence>
            {(chosen || cardShot) && !phone && (
              <SideCard key="chosen" label={cardShot ? `Shot: ${cardShot.title}` : `Step: ${words.what(chosen!)}`}>
                {cardShot ? (
                  <ShotCard
                    camera={camera}
                    showcase={showcase}
                    shot={cardShot}
                    selected={part}
                    readOnlyWhy={canEdit ? viewingWhy : (viewingWhy ?? "Only the builder can change the camera.")}
                    onAsk={canEdit && !viewingWhy ? () => onAsk([{ shot: cardShot.id, words: `Shot ${camera.chosenAt + 1}: ${cardShot.title}` }]) : undefined}
                    onPlay={() => camera.playShot(speedOf(player.settings))}
                    onClose={() => camera.choose(null)}
                  />
                ) : (
                  chosen && (
                    <StepCard
                      motion={saved}
                      timing={base}
                      step={chosen}
                      words={words}
                      onChange={canChange ? changeStep : undefined}
                      onFound={canChange ? changeFound : undefined}
                      onGlass={canChange ? (glass) => changeGlass(chosen, glass) : undefined}
                      onApprove={state.canApprove && !kinora?.ghost ? (on) => state.approve([chosen.id], on) : undefined}
                      onDelete={canChange ? () => remove(chosen) : undefined}
                      onAsk={canEdit ? onAsk : undefined}
                      onClose={close}
                      readOnlyWhy={canChange ? undefined : kinora?.ghost ? `Accept or reject ${AGENT}\u2019s change in the chat first.` : state.draft ? (canEdit ? "Accept all to change this step." : `Only the builder can accept ${AGENT}\u2019s draft.`) : (viewingWhy ?? "Only the builder can change the motion.")}
                    />
                  )
                )}
              </SideCard>
            )}
          </AnimatePresence>,
          cardPlace,
        )}
    </section>
  );
}
