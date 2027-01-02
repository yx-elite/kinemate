"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { BrandMark } from "@/components/brand-name";
import { useDark } from "@/hooks/use-dark";
import type { LogoOrder } from "./drawn-logo.worker";

/**
 * Our logo draws itself, line after line, while Kinora works out the first step. It says nothing of the machine. A worker draws it, so it
 * runs on evenly while the page is busy, and it rests while nobody can see it.
 */
export function DrawnLogo({ size = 180 }: { size?: number }) {
  const still = useReducedMotion();
  const dark = useDark();
  const place = useRef<HTMLDivElement>(null);
  const worker = useRef<Worker>(null);
  const moves = !still && typeof OffscreenCanvas !== "undefined";

  useEffect(() => {
    const box = place.current;
    if (!moves || !box) return;
    // Made here and not in the page's markup: a canvas can be handed to a worker only once.
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.round(size * devicePixelRatio);
    canvas.style.width = canvas.style.height = `${size}px`;
    box.append(canvas);
    // eslint-disable-next-line i18next/no-literal-string -- A file's name, which the builder reads here.
    const drawer = (worker.current = new Worker(new URL("./drawn-logo.worker.ts", import.meta.url), { type: "module" }));
    const tell = (order: LogoOrder, moved: Transferable[] = []) => drawer.postMessage(order, moved);
    const far = canvas.transferControlToOffscreen();
    tell({ canvas: far }, [far]);
    let inSight = true;
    const look = () => tell({ runs: inSight && !document.hidden });
    const watch = new IntersectionObserver(([entry]) => ((inSight = entry?.isIntersecting ?? true), look()));
    watch.observe(box);
    document.addEventListener("visibilitychange", look);
    look();
    return () => {
      watch.disconnect();
      document.removeEventListener("visibilitychange", look);
      drawer.terminate();
      worker.current = null;
      canvas.remove();
    };
  }, [moves, size]);
  useEffect(() => worker.current?.postMessage({ theme: dark ? "dark" : "light" } satisfies LogoOrder), [dark, moves, size]);

  return (
    <div ref={place} aria-hidden style={{ width: size, height: size }}>
      {!moves && <BrandMark size={size} />}
    </div>
  );
}
