"use client";

import type { Timing, TourLook, TourShot } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Maximize, Minimize, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type ReactNode, type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { menuOpen, typing } from "@/components/model/stage-tools";
import { useFullScreen } from "@/hooks/use-full-screen";
import { EASE_FLUID } from "@/lib/glide";
import { keyText } from "@/lib/shortcuts";
import { CalloutWords, CaptionWords, CinemaWords, useArrive } from "./tour-words";
import { TOUR_LOOKS, tourPlaying } from "./tour-meta";
import type { TourFrame, TourPlayer } from "./use-tour";

export { TOUR_LOOKS, tourPlaying };
const tourLooks = () => TOUR_LOOKS.map((value) => ({ value, label: t(`tour.looks.${value}`) }));

/** How long the controls stay after the pointer stops, in ms. */
const CONTROLS_STAY = 2400;

/** How big the ring is that the callout's line points at, from its middle, in pixels. */
const RING = 7;

/** Minutes and seconds, such as 0:07. */
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

type Props = {
  tour: TourPlayer;
  look: TourLook;
  onLook: (look: TourLook) => void;
  /** The machine's name, in the bar along the top. */
  name: string;
  timing: Timing;
  /** What a step does, such as "Lift to 40 mm", for the line that says what moves now. */
  stepWords: (step: string) => string | undefined;
  /** The parts a shot points at, for the callout's line: its own, or its step's. */
  partsOf: (shot: TourShot) => readonly string[];
  view: RefObject<PreviewHandle | null>;
  /** The stage, which goes full screen. */
  stage: RefObject<HTMLElement | null>;
};

/**
 * A tour on the stage, in one of three looks the builder switches between, even while it plays.
 * Cinema: black bars above and below, and the shot's title large and low on the left. Caption: the
 * shots as chapters along the top, and a band along the bottom with the shot's number and words.
 * Callout: a card beside what the shot shows, with a line to it. The controls come while the
 * pointer moves, and the keys work: Space waits or goes on, the arrows go to the shot before or
 * after, Escape or S ends it.
 */
export function Showcase({ tour, look, onLook, name, timing, stepWords, partsOf, view, stage }: Props) {
  // The last shot stays on screen while the bars leave, after the tour ended.
  const [kept, setKept] = useState({ state: tour.state, shots: tour.shots });
  if (tour.state && (tour.state !== kept.state || tour.shots !== kept.shots)) setKept({ state: tour.state, shots: tour.shots });
  const { state, shots } = tour.state ? tour : kept;
  const reduced = useReducedMotion() ?? false;
  const arrive = useArrive();
  const box = useRef<HTMLDivElement>(null);
  /** The dark over the picture, which a fade between two shots darkens. */
  const dim = useRef<HTMLDivElement>(null);
  const [awake, setAwake] = useState(true);
  const sleep = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wake = () => {
    setAwake(true);
    clearTimeout(sleep.current);
    sleep.current = setTimeout(() => setAwake(false), CONTROLS_STAY);
  };
  useEffect(() => {
    sleep.current = setTimeout(() => setAwake(false), CONTROLS_STAY);
    return () => clearTimeout(sleep.current);
  }, []);
  const { full, toggle: toggleFull } = useFullScreen(stage);
  // Leaving the tour leaves the full screen too.
  useEffect(() => () => void (document.fullscreenElement && document.exitFullscreen()), []);

  const index = state?.shot ?? 0;
  const shot = shots[index];
  /** Whether the shot's step moves now: its line says so. */
  const [live, setLive] = useState(false);
  const liveWas = useRef(false);
  const timeText = useRef<HTMLSpanElement>(null);
  const said = useRef("");
  /** Draws the callout's line from its card to the middle of what the shot shows, where it is now. */
  const pointAt = (root: HTMLElement, paths: readonly string[]) => {
    // Each is drawn twice at one place, light on a wider dark one, so it reads on a light wall, grey steel and a dark stage alike.
    const lines = root.querySelectorAll<SVGLineElement>("[data-lead]");
    const rings = root.querySelectorAll<SVGCircleElement>("[data-ring]");
    const card = root.querySelector<HTMLElement>("[data-callout]");
    const middle = paths.length ? view.current?.middleOf(paths) : null;
    const at = middle ? view.current?.onScreen([middle])[0] : null;
    for (const mark of [...lines, ...rings]) mark.style.setProperty("opacity", at && card ? "1" : "0");
    if (!at || !card) return;
    const [rect, own] = [card.getBoundingClientRect(), root.getBoundingClientRect()];
    const x = at.x < rect.left - own.left ? rect.left - own.left : rect.right - own.left;
    const y = Math.min(Math.max(at.y, rect.top - own.top + 16), rect.bottom - own.top - 16);
    // It ends at the ring, so the ring stays open.
    const short = Math.min(1, RING / Math.hypot(x - at.x, y - at.y));
    for (const line of lines) {
      line.setAttribute("x1", String(x));
      line.setAttribute("y1", String(y));
      line.setAttribute("x2", String(at.x + (x - at.x) * short));
      line.setAttribute("y2", String(at.y + (y - at.y) * short));
    }
    for (const ring of rings) {
      ring.setAttribute("cx", String(at.x));
      ring.setAttribute("cy", String(at.y));
    }
  };

  const onFrame = useEffectEvent((frame: TourFrame) => {
    const root = box.current;
    if (!root) return;
    if (dim.current) dim.current.style.opacity = String(frame.dark);
    const fill = root.querySelectorAll<HTMLElement>(`[data-fill="${frame.shot}"]`);
    for (const bar of fill) bar.style.transform = `scaleX(${frame.through})`;
    const time = shot?.step ? timing.times.get(shot.step) : undefined;
    const moving = time !== undefined && frame.playhead >= time.start && frame.playhead < time.end;
    if (moving !== liveWas.current) {
      liveWas.current = moving;
      setLive(moving);
    }
    const text = `${clock(frame.at)} / ${clock(frame.length)}`;
    if (timeText.current && text !== said.current) {
      said.current = text;
      timeText.current.textContent = text;
    }
    if (look === "callout") pointAt(root, shot ? partsOf(shot) : []);
  });
  useEffect(() => tour.onFrame(onFrame), [tour]);

  const keys = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || typing(event.target) || menuOpen() || event.metaKey || event.ctrlKey || event.altKey) return;
    // A control of the tour with the focus, such as Next shot or the look, takes Space and the arrows for itself.
    const control = event.target instanceof Element && event.target !== box.current && box.current?.contains(event.target);
    if (control && [" ", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
    if (event.key === "Escape" || event.key === "s" || event.key === "S") tour.stop();
    else if (event.key === " ") tour.pause();
    else if (event.key === "ArrowRight") tour.skip(1);
    else if (event.key === "ArrowLeft") tour.skip(-1);
    else return;
    event.preventDefault();
    wake();
  });
  // Before the stage hears them, so Escape ends the tour and keeps the chosen part.
  useEffect(() => {
    window.addEventListener("keydown", keys, { capture: true });
    return () => window.removeEventListener("keydown", keys, { capture: true });
  }, []);
  // The tour takes the keys from where it was started, such as a row of the chat, which has its own Escape and Space.
  const playing = Boolean(state);
  useEffect(() => box.current?.focus({ preventScroll: true }), [playing]);

  if (!state || !shot) return null;
  const shown = awake || state.paused;
  const nowWords = live && shot.step ? stepWords(shot.step) : undefined;
  const kicker = shot.step ? stepWords(shot.step) : shot.parts || partsOf(shot).length ? undefined : t("tour.player.whole");
  const bars = (height: string, children: ReactNode, bottom: ReactNode) => (
    <>
      <motion.div initial={{ y: "-100%" }} animate={{ y: 0 }} exit={{ y: "-100%" }} transition={{ duration: 0.5, ease: EASE_FLUID }} className={cn("absolute inset-x-0 top-0 flex items-center gap-4 bg-carbon px-[max(20px,4cqw)] text-paper", height)}>
        {children}
      </motion.div>
      <motion.div initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ duration: 0.5, ease: EASE_FLUID }} className="absolute inset-x-0 bottom-0 bg-carbon text-paper">
        {bottom}
      </motion.div>
    </>
  );
  const machine = <span className="min-w-0 flex-1 truncate text-xs text-paper/60 tabular-nums">{name}</span>;
  const count = (
    <span className="text-xs text-paper/60 tabular-nums">
      <b className="font-medium text-paper">{index + 1}</b> / {shots.length}
    </span>
  );
  const time = <span ref={timeText} className="shrink-0 text-xs text-paper/60 tabular-nums" />;

  return (
    <div ref={box} role="region" tabIndex={-1} aria-label={t("tour.name")} aria-roledescription={t("tour.role")} data-tour-plays onPointerMove={wake} onPointerDown={wake} className="@container/tour absolute inset-0 z-30 overflow-clip outline-none" style={{ cursor: shown ? undefined : "none" }}>
      {/* The picture goes dark in a fade between two shots, under the bars, the words and the controls. */}
      <div ref={dim} aria-hidden className="pointer-events-none absolute inset-0 bg-carbon opacity-0" />
      {look === "cinema" &&
        bars(
          "h-[max(40px,7cqh)]",
          <>
            {machine}
            {count}
          </>,
          <div className="flex h-[max(44px,7cqh)] items-center gap-5 px-[max(20px,4cqw)]">
            <Progress shots={shots} index={index} />
            {time}
          </div>,
        )}
      {look === "cinema" && <CinemaWords id={shot.id} title={shot.title} words={shot.words} kicker={kicker && <Kicker live={live}>{kicker}</Kicker>} foot="max(44px, 7cqh)" />}
      {look === "caption" &&
        bars(
          "h-[max(44px,7cqh)] items-end pb-2.5",
          <Chapters shots={shots} index={index} />,
          <CaptionWords
            id={shot.id}
            n={index + 1}
            title={shot.title}
            words={shot.words}
            now={<AnimatePresence>{nowWords && <motion.div key={nowWords} {...arrive} className="shrink-0 max-md:hidden"><Kicker live>{t("tour.player.now", { step: nowWords })}</Kicker></motion.div>}</AnimatePresence>}
          />,
        )}
      {look === "callout" && (
        <>
          {bars(
            "h-[max(32px,5.5cqh)]",
            <>
              {machine}
              {count}
            </>,
            <div className="flex h-[max(36px,6.5cqh)] items-center gap-4 px-[max(20px,4cqw)]">
              <Progress shots={shots} index={index} numbered />
            </div>,
          )}
          <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible">
            {/* The dark ones first, so the light line runs into the light ring. */}
            <line data-lead className="stroke-carbon/85 transition-opacity duration-300" strokeWidth={4} style={{ opacity: 0 }} />
            <circle data-ring r={RING} className="fill-none stroke-carbon/85 transition-opacity duration-300" strokeWidth={4.5} style={{ opacity: 0 }} />
            <line data-lead className="stroke-paper transition-opacity duration-300" strokeWidth={1.5} style={{ opacity: 0 }} />
            <circle data-ring r={RING} className="fill-none stroke-paper transition-opacity duration-300" strokeWidth={2} style={{ opacity: 0 }} />
          </svg>
          <CalloutWords
            id={shot.id}
            title={shot.title}
            words={shot.words}
            top="max(32px, 5.5cqh)"
            now={<AnimatePresence initial={false}>{nowWords && <motion.div key={nowWords} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}><Kicker live onPage>{t("tour.player.now", { step: nowWords })}</Kicker></motion.div>}</AnimatePresence>}
          />
        </>
      )}
      <AnimatePresence>
        {shown && (
          <motion.div
            initial={{ opacity: 0, y: reduced ? 0 : 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : 6 }}
            transition={{ duration: 0.2 }}
            className={cn("menu absolute inset-x-0 mx-auto flex w-fit items-center gap-0.5 p-1", look === "caption" ? "bottom-[calc(max(96px,17cqh)+16px)]" : look === "cinema" ? "bottom-[calc(max(44px,7cqh)+16px)] right-[max(20px,4cqw)] left-auto mx-0" : "bottom-[calc(max(36px,6.5cqh)+16px)]")}
          >
            <Control label={t("tour.player.before")} keys="←" onClick={() => tour.skip(-1)}>
              <SkipBack size={16} />
            </Control>
            <Control label={t(state.paused ? "common.play" : "common.pause")} keys={t("shortcuts.keys.space")} onClick={() => tour.pause()}>
              {state.paused ? <Play size={16} /> : <Pause size={16} />}
            </Control>
            <Control label={t("tour.player.next")} keys="→" onClick={() => tour.skip(1)}>
              <SkipForward size={16} />
            </Control>
            <span aria-hidden className="mx-1 h-4 w-px bg-border" />
            <Segmented size="sm" label={t("tour.player.look")} value={look} onChange={onLook} choices={tourLooks()} />
            <span aria-hidden className="mx-1 h-4 w-px bg-border" />
            <Control label={t(full ? "tour.player.leaveFullScreen" : "tour.player.fullScreen")} onClick={toggleFull}>
              {full ? <Minimize size={16} /> : <Maximize size={16} />}
            </Control>
            <Button variant="quiet" size="sm" onClick={tour.stop} className="gap-1.5 pl-1.5">
              <X size={16} />
              <span>{keyText("esc", false)}</span>
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** A quiet icon button of the tour's controls, named by its tooltip, with its key. */
function Control({ label, keys, onClick, children }: { label: string; keys?: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger aria-label={label} render={<Button variant="quiet" size="icon-sm" onClick={onClick} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent side="top">
        {label}
        {keys && <span className="ml-1.5 text-muted-foreground">{keys}</span>}
      </TooltipContent>
    </Tooltip>
  );
}

/** A dot and a short line above a title. The dot is lime while what it names moves now, or the live colour on a card in the page's colours (`onPage`). */
function Kicker({ live, onPage = false, children }: { live: boolean; onPage?: boolean; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2 text-[13px] leading-5">
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", !live ? "bg-current opacity-50" : onPage ? "bg-live" : "bg-lime")} />
      <span className="truncate">{children}</span>
    </span>
  );
}

/** One thin line for each shot: those seen in the text colour, the one on screen filling in lime as it goes. */
function Progress({ shots, index, numbered = false }: { shots: readonly TourShot[]; index: number; numbered?: boolean }) {
  return (
    <ol aria-label={t("tour.shots")} className="flex min-w-0 flex-1 items-center gap-1.5">
      {shots.map((shot, at) => (
        <li key={shot.id} aria-label={shot.title} aria-current={at === index ? "step" : undefined} className="flex min-w-0 flex-1 items-center gap-1.5" data-says={shot.title}>
          {numbered && <span className={cn("text-[10.5px] tabular-nums", at === index ? "text-paper" : "text-paper/50")}>{at + 1}</span>}
          <Line done={at < index} on={at === index} at={at} className="flex-1" />
        </li>
      ))}
    </ol>
  );
}

/** The shots as chapters along the top: each one's title over its line. */
function Chapters({ shots, index }: { shots: readonly TourShot[]; index: number }) {
  return (
    <ol aria-label={t("tour.shots")} className="flex min-w-0 flex-1 gap-3">
      {shots.map((shot, at) => (
        <li key={shot.id} aria-current={at === index ? "step" : undefined} className="flex min-w-0 flex-1 flex-col gap-2">
          <span className={cn("truncate text-xs", at === index ? "text-paper" : "text-paper/50")}>{shot.title}</span>
          <Line done={at < index} on={at === index} at={at} className="w-full" />
        </li>
      ))}
    </ol>
  );
}

/** A shot's line: a faint track, full once seen, filling in lime while the shot is on screen. */
function Line({ done, on, at, className }: { done: boolean; on: boolean; at: number; className: string }) {
  return (
    <span className={cn("meter relative block h-0.5 min-w-2 shrink-0 overflow-clip bg-paper/20", className)}>
      {(done || on) && <span data-fill={on ? at : undefined} className={cn("absolute inset-0 origin-left", on ? "bg-lime" : "bg-paper")} style={on ? { transform: "scaleX(0)" } : undefined} />}
    </span>
  );
}
