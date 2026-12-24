"use client";

import type { LookFile } from "@kinemate/schema";
import { ModelPreview, type PreviewHandle } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { useEffect, useRef } from "react";
import { around } from "./orbit";
import type { Processed } from "./processed";

/** How many pictures a machine has, and how far round it they go to each side, in degrees: under 3 degrees apart, so turning it looks smooth. */
const FRAMES = 31;
const REACH = 42;
const MIDDLE = (FRAMES - 1) / 2;
/** How wide a picture is, in pixels: sharp on a card of 360 px on a 2x screen. */
const WIDTH = 720;
/** How long the camera must rest before the first picture, and the longest wait for it, in milliseconds: it frames the machine again once its box has its size. */
const [RESTS, SETTLES] = [100, 600];

/** Lets the page draw between two pictures, so it stays quick while they are taken. */
const breath = () => new Promise<void>((done) => ("requestIdleCallback" in window ? requestIdleCallback(() => done(), { timeout: 200 }) : setTimeout(done, 30)));

/** Where the camera is once it rests. */
async function rested<Pose>(pose: () => Pose): Promise<Pose> {
  const until = performance.now() + SETTLES;
  for (let [last, since] = ["", 0]; ; ) {
    await new Promise((done) => setTimeout(done, 20));
    const [now, time] = [pose(), performance.now()];
    // It comes to rest ever more slowly, so the last bits of it don't count.
    const seen = JSON.stringify(now, (_, value) => (typeof value === "number" ? Number(value.toPrecision(3)) : value)) ?? "";
    if (seen !== last) [last, since] = [seen, time];
    if (time - since > RESTS || time > until) return now;
  }
}

/** One machine to take pictures of: the one from the front corner, or with `turns` all of them. `stamp` says what they are of, and `updatedAt` which change of the module. */
export type Job = { key: string; updatedAt: string; stamp: string; src: string; revision: Processed; look: LookFile; turns: boolean };

/**
 * The hidden 3D view: it draws one machine, waits for it to settle, and hands back its pictures. They are
 * see-through beside the machine, so it stands on whatever is behind it. Without a graphics chip only the
 * middle one is ever taken: each picture there holds the page still. `whole` says whether more are to come.
 */
export function Photographer({ job: { src, revision, look, turns }, onShots }: { job: Job; onShots: (frames: Blob[], whole: boolean) => void }) {
  const view = useRef<PreviewHandle>(null);
  const plain = useRef(false);
  const started = useRef(false);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  const take = async () => {
    const pose = await rested(() => view.current?.pose());
    if (!pose) return !gone.current && onShots([], true);
    const frames: Blob[] = [];
    for (const at of plain.current || !turns ? [MIDDLE] : Array.from({ length: FRAMES }, (_, index) => index)) {
      await breath();
      if (gone.current) return;
      const [picture] = view.current?.snapshots([{ pose: around(pose, revision.placement.up, ((at - MIDDLE) / MIDDLE) * REACH), at: 0 }], WIDTH / Math.min(devicePixelRatio, 2), "image/webp") ?? [];
      if (picture) frames.push(await (await fetch(picture)).blob());
    }
    if (!gone.current) onShots(frames, turns || plain.current);
  };
  return (
    <div aria-hidden className="pointer-events-none fixed top-0 -left-[10000px] h-[405px] w-[720px]">
      <ModelPreview
        ref={view}
        src={src}
        label={t("machine.takingPictures")}
        dark={false}
        placement={revision.placement}
        light={look.light}
        materials={look.materials}
        className="size-full"
        onDrawn={(drawn) => {
          plain.current = drawn.plain;
        }}
        onState={(state) => {
          // The view tells its state again on every draw of this card, so the pictures are taken once.
          if (started.current || state === "loading") return;
          started.current = true;
          if (state === "failed") onShots([], true);
          else void take();
        }}
      />
    </div>
  );
}
