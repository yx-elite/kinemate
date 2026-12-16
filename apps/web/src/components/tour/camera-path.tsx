"use client";

import type { Timing, TourShot } from "@kinemate/schema";
import { type CameraPose, type PreviewHandle, shotPose } from "@kinemate/viewer";
import { cn } from "cn";
import { Pause, Play, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { CARD_TITLE } from "@/components/model/stage-card";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MOVE_NAMES, clock } from "./tour-card";
import { momentOf, type Pass, passOf } from "./tour-path";
import { shotBases } from "./use-tour";
import type { Showcase } from "./use-showcase";
import { alongSide } from "./auto-tour";
import { Still } from "./still";

/** How many points each move and each glide is drawn with. */
const POINTS = 16;
type Side = "above" | "side";
const SIDES = [
  { value: "above" as const, label: "Above" },
  { value: "side" as const, label: "Side" },
];

type Props = {
  showcase: Showcase;
  view: RefObject<PreviewHandle | null>;
  /** The machine's up and front, for the views from above and from the side. */
  placement: { up: "y" | "z"; front: "+x" | "-x" | "+y" | "-y" | "+z" | "-z" };
  /** Whether the stage behind is dark, so the path is drawn light. */
  dark: boolean;
  /** Says how tall the board along the bottom stands, in pixels. */
  onHeight: (height: number) => void;
  onDone: () => void;
  onPlay: (from: number) => void;
};

/**
 * How the camera flows through the tour, seen from above or from the side: each shot is a numbered
 * pin where its camera starts and a line with an arrow for its move, and dotted lines are the glides
 * between shots. Under it, the storyboard, one picture per shot, and a ruler of the shots against
 * the steps they wait for. Play runs the tour's camera along the path, with the machine moving, while
 * the view stays where it is. You can still turn the view.
 */
export function CameraPath({ showcase, view, placement, dark, onHeight, onDone, onPlay }: Props) {
  const { shots, timing, pictures } = showcase;
  const reduced = useReducedMotion() ?? false;
  const sky = useMemo(() => (placement.up === "z" ? [0, 0, 1] : [0, 1, 0]), [placement.up]);
  const [side, setSide] = useState<Side>("above");
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const svg = useRef<SVGSVGElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  /**
   * The path in the machine's frame: each shot's framing, the pass from the first shot, and the
   * points of each move and each glide. Found a frame after the shots change, and kept with the shots
   * and timing it was found for, so a path of shots that are gone, as after an Undo, never shows.
   */
  const [found, setFound] = useState<{ path: Path | null; shots: typeof shots; timing: typeof timing } | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setFound({ path: pathOf(view.current, shots, timing, showcase.partsOf, sky), shots, timing }));
    return () => cancelAnimationFrame(frame);
  }, [view, shots, timing, showcase.partsOf, sky]);
  const path = found && found.shots === shots && found.timing === timing ? found.path : null;

  // The board takes room along the bottom, which the view frames above.
  useEffect(() => {
    const box = board.current;
    if (!box) return;
    const watch = new ResizeObserver(() => onHeight(box.offsetHeight + 12));
    watch.observe(box);
    return () => {
      watch.disconnect();
      onHeight(0);
    };
  }, [onHeight]);

  // The view goes above or beside the whole path, and back to where it was at the end.
  useEffect(() => {
    const stage = view.current;
    const home = stage?.pose() ?? null;
    return () => {
      if (home) stage?.goTo(home);
    };
  }, [view]);
  useEffect(() => {
    if (!path) return;
    const points = path.legs.flatMap((leg) => [...leg.glide, ...leg.move, leg.aim.target]);
    const low = [0, 1, 2].map((axis) => Math.min(...points.map((point) => point[axis]!)));
    const high = [0, 1, 2].map((axis) => Math.max(...points.map((point) => point[axis]!)));
    const from = side === "above" ? (sky as [number, number, number]) : (alongSide(placement.front) as [number, number, number]);
    // Once the board's room is known, a frame later.
    const frame = requestAnimationFrame(() => view.current?.fitBox(low, high, true, from));
    return () => cancelAnimationFrame(frame);
  }, [path, side, sky, placement.front, view]);

  /** How far the camera's run along the path got, in seconds of the pass. */
  const t = useRef(0);
  const draw = useEffectEvent(() => {
    const stage = view.current;
    const box = svg.current;
    if (!stage || !box || !path) return;
    const flat = path.legs.flatMap((leg) => [...leg.glide, ...leg.move, leg.move[0]!, leg.aim.target]);
    const seen = stage.onScreen(flat);
    const line = (from: number, count: number) =>
      seen
        .slice(from, from + count)
        .flatMap((point, n) => (point ? [`${n === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`] : []))
        .join(" ");
    const each = 2 * (POINTS + 1) + 2;
    path.legs.forEach((_, leg) => {
      const from = leg * each;
      box.querySelector(`[data-glide="${leg}"]`)?.setAttribute("d", leg === 0 ? "" : line(from, POINTS + 1));
      for (const move of box.querySelectorAll(`[data-move="${leg}"]`)) move.setAttribute("d", line(from + POINTS + 1, POINTS + 1));
      const pin = seen[from + 2 * (POINTS + 1)];
      const aim = seen[from + 2 * (POINTS + 1) + 1];
      const mark = box.querySelector<SVGGElement>(`[data-pin="${leg}"]`);
      mark?.setAttribute("transform", pin ? `translate(${pin.x.toFixed(1)} ${pin.y.toFixed(1)})` : "translate(-99 -99)");
      box.querySelector(`[data-aim="${leg}"]`)?.setAttribute("d", pin && aim ? `M${pin.x.toFixed(1)} ${pin.y.toFixed(1)} L${aim.x.toFixed(1)} ${aim.y.toFixed(1)}` : "");
    });
    // The camera on its run along the path, with what it looks at.
    const moment = momentOf(path.pass, t.current, shots, path.bases, timing, sky, reduced);
    const [camera, target] = stage.onScreen([moment.pose.position, moment.pose.target]);
    const runner = box.querySelector<SVGGElement>("[data-camera]");
    runner?.setAttribute("transform", camera ? `translate(${camera.x.toFixed(1)} ${camera.y.toFixed(1)})` : "translate(-99 -99)");
    box.querySelector("[data-look]")?.setAttribute("d", camera && target ? `M${camera.x.toFixed(1)} ${camera.y.toFixed(1)} L${target.x.toFixed(1)} ${target.y.toFixed(1)}` : "");
    if (head.current) head.current.style.left = `${(100 * t.current) / path.pass.times.length}%`;
    return moment;
  });
  useEffect(() => {
    let frame = 0;
    let before = performance.now();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const seconds = Math.min((now - before) / 1000, 0.1);
      before = now;
      if (playing && path) {
        t.current = (t.current + seconds) % path.pass.times.length;
        const moment = draw();
        if (moment) {
          if (timing.cycle > 0) view.current?.setPlayhead(moment.playhead);
          setCurrent(moment.shot);
        }
      } else draw();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, path, timing.cycle, view]);
  /** Moves the camera's run to the start of shot `at`, and the machine to where the cycle is then. */
  const goTo = (at: number) => {
    const time = path?.pass.times.shots[at + 1];
    if (!time || !path) return;
    t.current = time.arrive;
    setCurrent(at);
    if (timing.cycle > 0) view.current?.setPlayhead(momentOf(path.pass, t.current, shots, path.bases, timing, sky, reduced).playhead);
  };

  const ink = dark ? "stroke-paper" : "stroke-carbon";
  const halo = dark ? "stroke-carbon/45" : "stroke-paper/80";
  return (
    <>
      <svg ref={svg} aria-hidden className="pointer-events-none absolute inset-0 z-10 size-full overflow-visible">
        <defs>
          <marker id="path-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 1 L9 5 L0 9 z" className={dark ? "fill-paper" : "fill-carbon"} />
          </marker>
        </defs>
        {shots.map((shot, at) => (
          <g key={shot.id}>
            <path data-glide={at} fill="none" className={ink} strokeWidth={1.25} strokeDasharray="2 5" strokeLinecap="round" opacity={0.7} />
            <path data-aim={at} fill="none" className={ink} strokeWidth={1} strokeDasharray="1 4" opacity={0.45} />
            <path data-move={at} fill="none" className={halo} strokeWidth={5} strokeLinecap="round" />
            <path data-move={at} fill="none" className={ink} strokeWidth={2} strokeLinecap="round" markerEnd="url(#path-arrow)" opacity={at === current ? 1 : 0.75} />
            <g data-pin={at}>
              <circle r={10} className={cn(at === current ? "fill-lime stroke-carbon/30" : dark ? "fill-paper stroke-carbon/40" : "fill-carbon stroke-paper/60")} strokeWidth={1.5} />
              <text textAnchor="middle" dy="0.35em" className={cn("font-mono text-[10.5px] font-medium", at === current || dark ? "fill-carbon" : "fill-paper")}>
                {at + 1}
              </text>
            </g>
          </g>
        ))}
        <path data-look fill="none" className="stroke-lime" strokeWidth={1.5} opacity={playing ? 0.9 : 0} />
        <g data-camera opacity={playing ? 1 : 0}>
          <circle r={6} className="fill-lime stroke-carbon/50" strokeWidth={1.5} />
        </g>
      </svg>
      <motion.div
        ref={board}
        role="region"
        aria-label="Camera path"
        initial={{ opacity: 0, y: reduced ? 0 : 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="menu absolute inset-x-3 bottom-3 z-20 mx-auto flex max-w-5xl flex-col"
      >
        <div className="flex h-12 shrink-0 items-center gap-2 pr-2.5 pl-3">
          <h2 className={CARD_TITLE}>Camera path</h2>
          <span className="text-xs text-muted-foreground tabular-nums">{`${shots.length} shots · ${clock(showcase.length)}`}</span>
          <Segmented size="sm" label="Look at the path from" value={side} onChange={setSide} choices={SIDES} className="ml-auto" />
          <Button variant="raised" size="sm" onClick={() => setPlaying(!playing)} className="pl-2">
            {playing ? <Pause size={14} /> : <Play size={14} />}
            {playing ? "Pause" : "Run the camera"}
          </Button>
          <Button size="sm" onClick={() => onPlay(current)} className="pl-2">
            <Play size={14} />
            Play tour
          </Button>
          <Button variant="quiet" size="icon-sm" aria-label="Close the camera path" onClick={onDone} className="-mr-1.5">
            <X size={16} />
          </Button>
        </div>
        <ScrollArea className="w-full">
          <ol aria-label="Storyboard" className="flex gap-2 px-3 pb-2.5">
            {shots.map((shot, at) => (
              <li key={shot.id} className="w-36 shrink-0">
                <button type="button" aria-current={at === current ? "step" : undefined} onClick={() => goTo(at)} className="focus-ring item flex w-full flex-col gap-1.5 p-1 text-left">
                  <Still picture={pictures[at]} className={cn("relative aspect-video w-full outline-2 outline-offset-2 outline-transparent", at === current && "outline-primary")}>
                    <span className="absolute top-1 left-1 font-mono text-[10.5px] text-paper drop-shadow-sm tabular-nums">{at + 1}</span>
                  </Still>
                  <span className="truncate text-xs font-medium">{shot.title}</span>
                  <span className="-mt-1 truncate font-mono text-[10.5px] text-muted-foreground">{`${MOVE_NAMES[shot.move]} · ${shot.seconds} s`}</span>
                </button>
              </li>
            ))}
          </ol>
        </ScrollArea>
        {path && <Ruler showcase={showcase} pass={path.pass} current={current} head={head} />}
      </motion.div>
    </>
  );
}

type Path = { pass: Pass; bases: CameraPose[]; legs: { glide: number[][]; move: number[][]; aim: CameraPose }[] };

/** The camera's path through the tour of `shots`, from the first shot on, as the 3D view frames each. Null while no model shows. */
function pathOf(stage: PreviewHandle | null, shots: readonly TourShot[], timing: Timing, partsOf: (step: string) => readonly string[], sky: readonly number[]): Path | null {
  const bases = stage && shotBases(stage, shots, timing, partsOf);
  if (!bases || shots.length === 0) return null;
  const pass = passOf(shots, 0, timing, shotPose(bases[0]!, shots[0]!.move, 0, sky));
  const at = (t: number) => momentOf(pass, t, shots, bases, timing, sky, false).pose;
  const along = (from: number, to: number) => Array.from({ length: POINTS + 1 }, (_, n) => at(from + ((to - from) * n) / POINTS).position);
  // The pass's first time is the still start; each shot after it is one of the tour's.
  const legs = pass.times.shots.slice(1).map((time) => ({ glide: along(time.start, time.arrive), move: along(time.arrive, time.end), aim: at((time.arrive + time.end) / 2) }));
  return { pass, bases, legs };
}

/** The ruler under the storyboard: each shot as a bar in the tour's time, its glide in hatching, and under it the step it waits for, when the cycle runs it. */
function Ruler({ showcase, pass, current, head }: { showcase: Showcase; pass: Pass; current: number; head: RefObject<HTMLDivElement | null> }) {
  const { shots, timing, steps } = showcase;
  const length = pass.times.length || 1;
  const share = (seconds: number) => `${(100 * seconds) / length}%`;
  return (
    <div className="flex flex-col gap-1 border-t px-3 py-2.5">
      {(["Shots", "Steps"] as const).map((lane) => (
        <div key={lane} className="flex items-center gap-2">
          <span className="w-10 shrink-0 text-[11px] text-muted-foreground">{lane}</span>
          <div className="relative h-5 flex-1">
            {pass.times.shots.slice(1).map((time, n) => {
              const shot = shots[pass.order[n]!]!;
              if (lane === "Shots") {
                return (
                  <div key={shot.id} style={{ left: share(time.start), width: share(time.end - time.start) }} data-running={pass.order[n] === current ? "" : undefined} className="bar absolute inset-y-0 flex overflow-clip">
                    <span aria-hidden style={{ width: share(time.arrive - time.start), backgroundImage: "repeating-linear-gradient(135deg, var(--border) 0 1px, transparent 1px 5px)" }} className="h-full shrink-0" />
                    <span className="truncate px-1.5 font-mono text-[10.5px] leading-5">{n + 1}</span>
                  </div>
                );
              }
              const step = shot.step ? timing.times.get(shot.step) : undefined;
              if (!step || timing.cycle <= 0) return null;
              // The run of the step this shot shows: under way as the camera gets there, or next after it.
              const [stands, lasts] = [(pass.times.from + time.arrive) % timing.cycle, step.end - step.start];
              const ahead = (((step.start - stands) % timing.cycle) + timing.cycle) % timing.cycle;
              const begins = timing.cycle - ahead < lasts ? time.arrive - (timing.cycle - ahead) : time.arrive + ahead;
              return (
                <div key={shot.id} style={{ left: share(Math.max(0, begins)), width: share(step.end - step.start) }} className="bar absolute inset-y-0 overflow-clip" title={steps.find((other) => other.id === shot.step)?.label}>
                  <span className="block truncate px-1.5 text-[11px] leading-5">{steps.find((other) => other.id === shot.step)?.label}</span>
                </div>
              );
            })}
            {lane === "Shots" && <div ref={head} aria-hidden className="absolute -inset-y-1 w-0.5 -translate-x-px bg-foreground" />}
          </div>
        </div>
      ))}
    </div>
  );
}
