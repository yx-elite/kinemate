"use client";

import type { LookFile } from "@kinemate/schema";
import { ModelPreview, type PreviewHandle } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { useEffect, useRef } from "react";
import type { Processed } from "./processed";

/** How wide the picture is, in pixels: sharp on a card of 360 px on a 2x screen. Its box below has the shape of a tile, 16 to 10, so the live machine is as big as its picture. */
const WIDTH = 720;
/** How long the camera must rest before the first picture, and the longest wait for it, in milliseconds: it frames the machine again once its box has its size. */
const [RESTS, SETTLES] = [100, 600];

/** Lets the page draw first, so it stays quick while a picture is taken. */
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

/** One machine to take the picture of. `stamp` says what it is of, and `updatedAt` which change of the module. */
export type Job = { key: string; updatedAt: string; stamp: string; src: string; revision: Processed; look: LookFile };

/**
 * The hidden 3D view: it draws one machine from its front corner, waits for it to settle, and hands back its picture, or
 * null when there is none. The picture is see-through beside the machine, so it stands on whatever is behind it.
 */
export function Photographer({ job: { src, revision, look }, onShot }: { job: Job; onShot: (picture: Blob | null) => void }) {
  const view = useRef<PreviewHandle>(null);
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
    await breath();
    if (gone.current) return;
    const [picture] = (pose && view.current?.snapshots([{ pose, at: 0 }], WIDTH / Math.min(devicePixelRatio, 2), "image/webp")) || [];
    const taken = picture ? await (await fetch(picture)).blob() : null;
    if (!gone.current) onShot(taken);
  };
  return (
    <div aria-hidden className="pointer-events-none fixed top-0 -left-[10000px] h-[450px] w-[720px]">
      <ModelPreview
        ref={view}
        src={src}
        label={t("machine.takingPictures")}
        dark={false}
        placement={revision.placement}
        light={look.light}
        materials={look.materials}
        className="size-full"
        onState={(state) => {
          // The view tells its state again on every draw of this card, so the picture is taken once.
          if (started.current || state === "loading") return;
          started.current = true;
          if (state === "failed") onShot(null);
          else void take();
        }}
      />
    </div>
  );
}
