"use client";

import { dollyOf, type ShotMove, type TourShot, type TourTransition, walkOf } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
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

/** Each move by its icon. Its name is `moveName`. */
export const MOVES: Record<MoveKind, { Icon: (props: IconProps) => ReactNode }> = {
  hold: { Icon: drawn(<>{dot(12, 5)}<path d="M12 14v-3" /><rect x={7} y={14} width={10} height={7} rx={2} /></>) },
  push: { Icon: drawn(<>{dot(12, 4)}<path d="M12 21V10m-4.5 4.5L12 10l4.5 4.5" /></>) },
  pull: { Icon: drawn(<>{dot(12, 4)}<path d="M12 10v11m-4.5-4.5L12 21l4.5-4.5" /></>) },
  orbit: { Icon: drawn(<>{dot(12, 12)}<path d="M20.5 12A8.5 8.5 0 1 1 17 5.1M17.5 1.5v4h-4" /></>) },
  slide: { Icon: drawn(<>{dot(12, 6)}<path d="M3 17h18m-4.5-4.5L21 17l-4.5 4.5" /></>) },
  crane: { Icon: drawn(<path d="M5 21h14M12 17V4M7 9l5-5 5 5" />) },
  follow: { Icon: lucide(LocateFixed) },
  walk: { Icon: lucide(Footprints) },
  way: { Icon: drawn(<><circle cx={5} cy={18} r={2} fill="currentColor" /><path d="M8.5 16.5C13 14 10 9 18 6m-4.5-1.5L18 6l-1.5 4.5" /></>) },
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

/** The name of a move, such as "Push in". */
export const moveName = (move: MoveKind) => t(`tour.moves.${move}`);

/** Seconds with at most one decimal, such as "1.5 s". */
const secondsText = (seconds: number) => t("when.seconds", { seconds: numberText(seconds, 1) });

/** What a shot's camera does and how long the shot lasts, such as "Push in · 6 s". */
export const shotMove = (shot: TourShot) => `${moveName(moveOf(shot))} · ${secondsText(Number(shot.seconds.toFixed(1)))}`;

/** How the film goes into a shot, each by its name and how long it takes. */
export const waysIn = (): readonly { value: TourTransition; label: string; time?: string }[] => [
  { value: "glide", label: t("tour.waysIn.glide"), time: secondsText(1.5) },
  { value: "cut", label: t("tour.waysIn.cut") },
  { value: "fade", label: t("tour.waysIn.fade"), time: secondsText(1) },
];
export const wayInOf = (transition: TourTransition = "glide") => waysIn().find(({ value }) => value === transition)!;

/** The camera's moves as pictures, four in a row, with the chosen one raised. `value` may be none of them, for a camera with a way of its own. */
export function MoveGrid({ value, onPick }: { value: MoveKind | null; onPick: (move: CameraMove) => void }) {
  const { track, thumb, placed } = useThumb<HTMLDivElement>("[aria-pressed=true]", [value]);
  return (
    <div ref={track} data-guide="shot-move" role="group" aria-label={t("tour.move")} className="track relative isolate grid grid-cols-4 gap-0.5">
      {thumb}
      {PICKS.map((move) => {
        const { Icon } = MOVES[move];
        return (
          <button
            key={move}
            type="button"
            aria-pressed={value === move}
            onClick={() => onPick(move)}
            className={cn("item flex h-12 min-w-0 flex-col items-center justify-center gap-1 text-[11px] leading-none font-medium text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50 aria-pressed:text-foreground", placed && "segment-flat")}
          >
            <Icon size={18} strokeWidth={1.75} />
            {moveName(move)}
          </button>
        );
      })}
    </div>
  );
}
