import { useEffect, useEffectEvent, useRef } from "react";
import type { CameraLine } from "@/components/tour/use-camera-line";
import type { Player } from "./use-player";

/** How the film plays with the player's speed and its Go round again. */
export const speedOf = ({ speed, loop }: Player["settings"]) => ({ speed: Number(speed), loop });

/**
 * `player`, as the timeline's buttons and keys use it. In Camera view Play plays the film: the playhead runs through the
 * shots and jumps over what none shows. In Free view, and while it pauses after each step, it plays the cycle as ever. Going from one
 * view to the other while it plays, it plays on the other way.
 */
export function useFilmPlayer(player: Player, camera: CameraLine): Player {
  const { mode, clock } = camera;
  const { onFrame, settings } = player;
  const { sync } = clock;
  useEffect(() => onFrame(sync), [onFrame, sync]);

  const films = mode === "camera" && !settings.pauseEach;
  const was = useRef(mode);
  const handOver = useEffectEvent(() => {
    if (films && player.playing) clock.play(speedOf(settings));
    else if (mode === "free" && clock.playing) {
      clock.pause();
      player.play(settings);
    }
  });
  useEffect(() => {
    if (was.current !== mode) handOver();
    was.current = mode;
  }, [mode]);

  return {
    ...player,
    playing: player.playing || clock.playing,
    change(next) {
      player.change(next);
      if (!clock.playing) return;
      const all = { ...settings, ...next };
      clock.change(speedOf(all));
      if (!all.pauseEach) return;
      clock.pause();
      player.play(all);
    },
    toggle() {
      if (clock.playing) clock.pause();
      else if (films && !player.playing) clock.play(speedOf(settings));
      else player.toggle();
    },
    play(next, until) {
      clock.pause();
      player.play(next, until);
    },
    nextStep() {
      clock.pause();
      player.nextStep();
    },
  };
}
