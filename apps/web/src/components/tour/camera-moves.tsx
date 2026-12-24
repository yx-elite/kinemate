"use client";

import { dollyOf, type ShotMove, type TourShot, type TourTransition, walkOf } from "@kinemate/schema";
import { cn } from "cn";
import { Footprints, LocateFixed, type LucideIcon } from "lucide-react";
import type { ReactNode, SVGProps } from "react";
import { useThumb } from "@/hooks/use-thumb";
import { oneView } from "./tour-path";

/** What a shot's camera does, as the card and the timeline name it: one of its moves, following a thing, a walk, or its own way from one view to another. */
export type CameraMove = ShotMove | "follow" | "walk";
export type MoveKind = CameraMove | "way";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

/** An icon of a move, drawn as Lucide draws: the dot is what the camera looks at, or the camera itself. */
function drawn(shapes: ReactNode) {
  return function MoveIcon({ size = 16, ...props }: IconProps) {
    return (
      <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
        {shapes}
      </svg>
    );
  };
}
/** An icon of Lucide's own, as `drawn` gives one. */
function lucide(Icon: LucideIcon) {
  return function MoveIcon({ size = 16, ...props }: IconProps) {
    return <Icon aria-hidden size={size} {...(props as object)} />;
  };
}
const dot = (cx: number, cy: number) => <circle cx={cx} cy={cy} r={2} fill="currentColor" />;

/** Each move by its name and its icon. */
export const MOVES: Record<MoveKind, { label: string; Icon: (props: IconProps) => ReactNode }> = {
  hold: { label: "Hold", Icon: drawn(<>{dot(12, 5)}<path d="M12 14v-3" /><rect x={7} y={14} width={10} height={7} rx={2} /></>) },
  push: { label: "Push in", Icon: drawn(<>{dot(12, 4)}<path d="M12 21V10m-4.5 4.5L12 10l4.5 4.5" /></>) },
  pull: { label: "Pull back", Icon: drawn(<>{dot(12, 4)}<path d="M12 10v11m-4.5-4.5L12 21l4.5-4.5" /></>) },
  orbit: { label: "Orbit", Icon: drawn(<>{dot(12, 12)}<path d="M20.5 12A8.5 8.5 0 1 1 17 5.1M17.5 1.5v4h-4" /></>) },
  slide: { label: "Slide", Icon: drawn(<>{dot(12, 6)}<path d="M3 17h18m-4.5-4.5L21 17l-4.5 4.5" /></>) },
  crane: { label: "Crane up", Icon: drawn(<path d="M5 21h14M12 17V4M7 9l5-5 5 5" />) },
  follow: { label: "Follow", Icon: lucide(LocateFixed) },
  walk: { label: "Walk", Icon: lucide(Footprints) },
  way: { label: "Start to end", Icon: drawn(<><circle cx={5} cy={18} r={2} fill="currentColor" /><path d="M8.5 16.5C13 14 10 9 18 6m-4.5-1.5L18 6l-1.5 4.5" /></>) },
};

/** The moves you pick one of, in the order the card shows them. */
const PICKS: readonly CameraMove[] = ["hold", "push", "pull", "orbit", "slide", "crane", "follow", "walk"];

/** What the camera of `shot` does: with a start and an end of its own it goes from one to the other, and with one view its move goes through that. */
export function moveOf(shot: Pick<TourShot, "camera" | "move">): MoveKind {
  const [camera, { move }] = [dollyOf(shot), shot];
  if (walkOf(shot)) return "walk";
  if (!camera) return move;
  if (camera.follow !== undefined) return "follow";
  return oneView(camera) ? move : "way";
}

/** What a shot's camera does and how long the shot lasts, such as "Push in · 6 s". */
export const shotMove = (shot: TourShot) => `${MOVES[moveOf(shot)].label} · ${Number(shot.seconds.toFixed(1))} s`;

/** How the film goes into a shot, each by its name and how long it takes. */
export const WAYS_IN: readonly { value: TourTransition; label: string; time?: string }[] = [
  { value: "glide", label: "Glide", time: "1.5 s" },
  { value: "cut", label: "Cut" },
  { value: "fade", label: "Fade", time: "1 s" },
];
export const wayInOf = (transition: TourTransition = "glide") => WAYS_IN.find(({ value }) => value === transition)!;

/** The camera's moves as pictures, four in a row, with the chosen one raised. `value` may be none of them, for a camera with a way of its own. */
export function MoveGrid({ value, onPick }: { value: MoveKind | null; onPick: (move: CameraMove) => void }) {
  const { track, thumb, placed } = useThumb<HTMLDivElement>("[aria-pressed=true]", [value]);
  return (
    <div ref={track} role="group" aria-label="Camera move" className="track relative isolate grid grid-cols-4 gap-0.5">
      {thumb}
      {PICKS.map((move) => {
        const { label, Icon } = MOVES[move];
        return (
          <button
            key={move}
            type="button"
            aria-pressed={value === move}
            onClick={() => onPick(move)}
            className={cn("item flex h-12 min-w-0 flex-col items-center justify-center gap-1 text-[11px] leading-none font-medium text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50 aria-pressed:text-foreground", placed && "segment-flat")}
          >
            <Icon size={18} strokeWidth={1.75} />
            {label}
          </button>
        );
      })}
    </div>
  );
}
