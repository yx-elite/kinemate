"use client";

import type { PreviewHandle } from "@kinemate/viewer";
import { Pause, Play, Repeat } from "lucide-react";
import { type RefObject, useEffect, useState } from "react";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";

const SPEEDS = ["0.25", "0.5", "1", "2"] as const;
type Speed = (typeof SPEEDS)[number];

const seconds = (value: number) => `${value.toFixed(1)} s`;

/**
 * Plays the machine's cycle in 3D: play and pause, go round again, how fast, and a line to drag
 * through the cycle, with the time and the cycle time. The 3D view keeps the clock, so playing
 * never waits on the page.
 */
export function PlayBar({ view, cycle }: { view: RefObject<PreviewHandle | null>; cycle: number }) {
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [speed, setSpeed] = useState<Speed>("1");

  useEffect(() => {
    const handle = view.current;
    handle?.watchPlayhead((time, plays) => {
      setAt(time);
      setPlaying(plays);
    });
    return () => handle?.watchPlayhead();
  }, [view]);

  const play = (next = { speed, loop }) => view.current?.play(Number(next.speed), next.loop);
  /** A change while it plays takes effect at once, from where it is. */
  const change = (next: { speed: Speed; loop: boolean }) => {
    setSpeed(next.speed);
    setLoop(next.loop);
    if (playing) play(next);
  };

  return (
    <section aria-label="Play the cycle" className="menu pointer-events-auto flex w-[min(36rem,100%)] items-center gap-2 p-1">
      <Button variant="quiet" size="icon-sm" aria-label={playing ? "Pause" : "Play"} disabled={cycle === 0} onClick={() => (playing ? view.current?.pause() : play())}>
        {playing ? <Pause /> : <Play />}
      </Button>
      <Slider label="Time in the cycle" value={Math.min(at, cycle)} min={0} max={cycle || 1} step={0.01} disabled={cycle === 0} valueText={seconds} onChange={(time) => view.current?.setPlayhead(time)} className="min-w-24 flex-1" />
      <span className="shrink-0 text-[13px] text-muted-foreground tabular-nums" aria-live="off">
        {at.toFixed(1)} / {seconds(cycle)}
      </span>
      <Button variant="quiet" size="icon-sm" aria-label="Go round again" aria-pressed={loop} onClick={() => change({ speed, loop: !loop })}>
        <Repeat />
      </Button>
      <Segmented size="sm" label="Speed" value={speed} onChange={(next) => change({ speed: next, loop })} choices={SPEEDS.map((value) => ({ value, label: `${value}×` }))} />
    </section>
  );
}
