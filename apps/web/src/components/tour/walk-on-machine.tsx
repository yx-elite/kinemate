"use client";

import type { ShotWalk } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { TriangleAlert } from "lucide-react";
import { motion, useIsPresent } from "motion/react";
import { type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useEffectEvent, useMemo, useRef } from "react";
import { useDrag } from "@/hooks/use-drag";
import { FADES, LABEL, lineThrough, put, putAt, type ScreenPoint, written } from "./on-machine";
import { type Point, pointInMetres } from "./tour-path";
import type { CameraLine, ChosenWalk } from "./use-camera-line";
import { addPoint, between, canAddPoint, canRemovePoint, movePoint, removePoint, stepOnFloor } from "./walk-edits";

/** How many pieces the way between two points is drawn in. */
const PIECES = 14;
/** The ring on the floor round the point you are at: how far from it, in metres, and in how many pieces. */
const RING = { far: 0.32, pieces: 36 };
/** How far an arrow key moves a point, in metres, and with Shift. */
const NUDGE = { small: 0.1, big: 0.5 };
/** For how many pictures the view must have stood still before it moves to show the whole way: it may be on its way back from Camera view. */
const RESTED = 5;
/** How much room the way's ends keep to the cards, in pixels. */
const MARGIN = 28;
/** A warning's words stand left of their place, or right of it nearer than this to the stage's left side, in pixels. */
const WORDS_ROOM = 280;

/** A point you hold: how it moves in the walk to a place on the floor, its number, and where it was on the page. */
type Held = { moved: (walk: ShotWalk, to: Point) => ShotWalk; n: number; x: number; y: number; to?: Point };

type Props = {
  view: RefObject<PreviewHandle | null>;
  line: CameraLine;
  walk: ChosenWalk;
  /** Which way is up in the machine's own frame. */
  sky: readonly number[];
  /** How many pixels of each side of the stage lie under cards. */
  beside: { left: number; right: number; top: number; bottom: number };
  canEdit: boolean;
};

/**
 * The chosen shot's walk in Free view, drawn on the floor as the view turns: the way it goes, its points by their
 * numbers, and a post under the camera that says how high it is carried. Drag a point to move it, or a
 * small round between two to add one there. The arrow keys move the point you are at, and Delete takes it away.
 * Where the walk goes through something stands a red dot that says what, and the way goes on dashed.
 */
export function WalkOnMachine({ view, line, walk, sky, beside, canEdit }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const { camera, way, spots } = walk;
  const { pointed, seen, unseen, now, setWalk } = line;
  const shotId = line.chosenShot?.id;
  const places = useMemo(() => {
    const count = (camera.points.length - 1) * PIECES;
    const at = (share: number): Point => way.at(share).toArray();
    const share = spots[0]?.share ?? 1;
    const shares = Array.from({ length: count + 1 }, (_, n) => n / count);
    return {
      free: [...shares.filter((one) => one < share), share].map(at),
      blocked: share < 1 ? [share, ...shares.filter((one) => one > share)].map(at) : [],
      points: camera.points.map((point) => pointInMetres(point.at)),
      handles: between(way).map(at),
      spots: spots.map((spot) => at(spot.share)),
    };
  }, [camera, way, spots]);
  /** The two ways along the floor, for the ring on it. */
  const [across, along] = sky[2] ? [[1, 0, 0], [0, 1, 0]] : [[1, 0, 0], [0, 0, 1]];

  /** False while it fades out, back to Camera view: the tour's camera holds the view then, so it must not move it any more. */
  const present = useIsPresent();
  /** Where the way's first point was drawn last, and for how many pictures it stood there. */
  const rest = useRef({ at: "", pictures: 0 });
  /** Has a walk you just made show whole, with what it looks at first and last, once the view stands still. */
  const showWhole = (stage: PreviewHandle, points: readonly (ScreenPoint | null)[]) => {
    const at = points.map((point) => point && written(point)).join();
    rest.current = { at, pictures: rest.current.at === at ? rest.current.pictures + 1 : 0 };
    if (rest.current.pictures < RESTED) return;
    unseen.put(null);
    const looked = line.chosen ? [line.chosen.start, line.chosen.end].flatMap(({ position, target }) => [position, target]) : [];
    stage.showPoints([...places.points, ...looked], { left: beside.left + MARGIN, right: beside.right + MARGIN, top: beside.top + MARGIN, bottom: beside.bottom + MARGIN });
  };

  const draw = useEffectEvent(() => {
    const [stage, root] = [view.current, box.current];
    if (!stage || !root) return;
    const all = (name: string) => root.querySelectorAll(`[data-${name}]`);
    const lines = (name: string, points: readonly (readonly number[])[], close = "") => {
      const drawn = points.length > 0 ? lineThrough(stage.onScreen(points)) : "";
      for (const one of all(name)) put(one, "d", drawn && drawn + close);
    };
    lines("free", places.free);
    lines("blocked", places.blocked);
    const on = places.points[pointed.now() ?? -1];
    const round = on ? Array.from({ length: RING.pieces }, (_, n) => (n / RING.pieces) * 2 * Math.PI) : [];
    lines("circle", round.map((angle) => on!.map((at, axis) => at + RING.far * (Math.cos(angle) * across![axis]! + Math.sin(angle) * along![axis]!))), "Z");

    const points = stage.onScreen(places.points);
    if (present && unseen.now() === shotId) showWhole(stage, points);
    for (const [n, at] of points.entries()) putAt(all("point")[n]!, at);
    if (canEdit) for (const [n, at] of stage.onScreen(places.handles).entries()) if (all("handle")[n]) putAt(all("handle")[n]!, at);
    for (const [n, at] of stage.onScreen(places.spots).entries()) {
      const spot = all("spot")[n]!;
      putAt(spot, at);
      put(spot, "data-side", at && at.x < WORDS_ROOM ? "right" : "left");
    }

    // The camera may be on its way through another shot: then no post stands on this way.
    const here = seen.now().id === shotId && !seen.now().gap ? now()?.pose : undefined;
    const feet = here && stage.cameraOnScreen(here) && stage.floorUnder(here.position);
    const post = here && feet ? stage.onScreen([here.position, feet]) : [];
    for (const one of all("post")) put(one, "d", lineThrough(post));
    const [top, foot] = post;
    putAt(all("height")[0]!, top && foot ? { x: (top.x + foot.x) / 2 + 10, y: (top.y + foot.y) / 2 - 11 } : null);
  });
  useEffect(() => view.current?.eachFrame(() => draw()), [view]);
  // Nothing is pointed at once the walk goes.
  useEffect(() => () => pointed.put(null), [pointed]);

  const drag = useDrag<Held>(
    (held, dx, dy) => {
      const to = view.current?.floorAt({ x: held.x + dx, y: held.y + dy });
      if (!to) return;
      held.to = to;
      pointed.put(held.n);
      setWalk((walk) => held.moved(walk, to), false);
    },
    ({ moved, to }) => to && setWalk((walk) => moved(walk, to)),
    { cutShort: line.letGo },
  );
  /** Takes hold of a point where it stands, wherever on it you pressed, so it never jumps to the pointer. */
  const grab = (event: PointerEvent<HTMLElement>, n: number, moved: Held["moved"] = (walk, to) => movePoint(walk, n, to)) => {
    if (event.button !== 0) return;
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    drag(event, { moved, n, x: left + width / 2, y: top + height / 2 });
  };
  const press = (event: KeyboardEvent, n: number) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const [stage, pose] = [view.current, view.current?.pose()];
    const [from, to] = [pose && stage?.floorUnder(pose.position), pose && stage?.floorUnder(pose.target)];
    const step = from && to && stepOnFloor(event.key, from, to, sky);
    if (step) setWalk((walk) => movePoint(walk, n, places.points[n]!.map((at, axis) => at + step[axis]! * (event.shiftKey ? NUDGE.big : NUDGE.small)) as Point));
    else if (event.key !== "Delete" && event.key !== "Backspace") return;
    else if (canRemovePoint(camera)) {
      setWalk((walk) => removePoint(walk, n));
      // The keys go to the point before the last one once that is gone, and never to the shot.
      if (n === camera.points.length - 1) box.current?.querySelectorAll<HTMLElement>("[data-point]")[n - 1]?.focus();
    }
    // The key is the point's: it never moves the playhead or deletes the shot.
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <motion.div ref={box} {...FADES} className="absolute inset-0">
      {/* Dark lines with a light edge, whatever the theme, as the camera's own. */}
      <svg aria-hidden className="absolute inset-0 size-full fill-none" strokeLinecap="round" strokeLinejoin="round">
        <path data-circle className="stroke-paper/85" strokeWidth={4.5} />
        <path data-circle className="fill-paper/25 stroke-carbon" strokeWidth={1.75} />
        <path data-blocked className="stroke-paper/85" strokeWidth={5.5} strokeDasharray="7 8" />
        <path data-blocked className="stroke-carbon" strokeWidth={2.5} strokeDasharray="7 8" />
        <path data-free className="stroke-paper/85" strokeWidth={5.5} />
        <path data-free className="stroke-carbon" strokeWidth={2.5} />
        <path data-post className="stroke-paper/85" strokeWidth={4.25} />
        <path data-post className="stroke-carbon" strokeWidth={1.25} />
      </svg>
      {canEdit &&
        canAddPoint(camera) &&
        places.handles.map((at, n) => (
          <button
            key={n}
            type="button"
            data-handle
            style={{ visibility: "hidden" }}
            aria-label={t("tour.walk.addBetween", { before: n + 1, after: n + 2 })}
            data-says={t("tour.walk.dragToAdd")}
            onPointerDown={(event) => grab(event, n + 1, (walk, to) => addPoint(walk, n, to))}
            onClick={(event) => event.detail === 0 && setWalk((walk) => addPoint(walk, n, at))}
            className="group focus-ring pointer-events-auto absolute top-0 left-0 -mt-2.5 -ml-2.5 grid size-5 cursor-grab touch-none place-items-center rounded-full active:cursor-grabbing"
          >
            <span className="size-2.5 rounded-full border-[1.5px] border-carbon bg-paper transition-[scale] duration-150 group-hover:scale-130" />
          </button>
        ))}
      {places.spots.map((_, n) => (
        <span key={n} data-spot style={{ visibility: "hidden" }} className="group absolute top-0 left-0">
          <span className="absolute -top-1.5 -left-1.5 size-3 rounded-full border-2 border-paper bg-bad" />
          <span className={cn(LABEL, "absolute -top-[11px] right-3.5 h-[22px] gap-1.5 whitespace-nowrap group-data-[side=right]:right-auto group-data-[side=right]:left-3.5")}>
            <TriangleAlert aria-hidden size={13} className="shrink-0 text-bad" />
            {line.spotWords(spots[n]!)}
          </span>
        </span>
      ))}
      <span data-height style={{ visibility: "hidden" }} className={cn(LABEL, "absolute top-0 left-0 h-[22px]")}>
        {t("common.metres", { value: numberText(Number((camera.eye / 1000).toFixed(2)), 2, { minimumFractionDigits: 2 }) })}
      </span>
      {places.points.map((_, n) => (
        <button
          key={n}
          type="button"
          data-point
          style={{ visibility: "hidden" }}
          disabled={!canEdit}
          aria-label={t("tour.walk.point", { number: n + 1 })}
          data-says={t("tour.walk.movePoint")}
          onPointerEnter={() => pointed.put(n)}
          onPointerLeave={() => pointed.put(null)}
          onFocus={() => pointed.put(n)}
          onBlur={() => pointed.put(null)}
          onPointerDown={(event) => grab(event, n)}
          onKeyDown={(event) => press(event, n)}
          onContextMenu={(event) => event.preventDefault()}
          className={cn("point-mark focus-ring absolute top-0 left-0 -mt-[11px] -ml-[11px] touch-none", canEdit && "pointer-events-auto cursor-grab active:cursor-grabbing")}
        >
          {n + 1}
        </button>
      ))}
    </motion.div>
  );
}
