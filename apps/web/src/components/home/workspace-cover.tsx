"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef } from "react";
import { COVER_HEIGHT, COVER_WIDTH, coverFallback, coverOf, drawCover } from "@/lib/cover";

/**
 * A workspace's soft pastel cover. Its colours and where they sit come from the workspace id, so it
 * looks the same everywhere. It drifts slowly while `moving`, and stays still otherwise. In dark mode
 * it is dimmed a little, so it sits quietly on carbon.
 */
export function WorkspaceCover({ id, moving }: { id: string; moving: boolean }) {
  const cover = useMemo(() => coverOf(id), [id]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const time = useRef(0);
  const still = useReducedMotion();

  useEffect(() => {
    const target = canvas.current?.getContext("2d");
    if (target) drawCover(target, cover, time.current);
  }, [cover]);

  useEffect(() => {
    const target = canvas.current?.getContext("2d");
    if (!moving || still || !target) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      time.current += (now - last) / 1000;
      last = now;
      if (drawCover(target, cover, time.current)) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [moving, still, cover]);

  return (
    <div aria-hidden className="aspect-[16/9] dark:brightness-82 dark:saturate-90" style={{ backgroundImage: coverFallback(cover) }}>
      {/* Empty until drawn, so the CSS version shows through until then, or for good without WebGL. */}
      <canvas ref={canvas} width={COVER_WIDTH} height={COVER_HEIGHT} className="block size-full" />
    </div>
  );
}
