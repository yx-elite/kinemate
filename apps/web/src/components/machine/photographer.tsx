"use client";

import type { LookFile } from "@kinemate/schema";
import { ModelPreview, type PreviewHandle, type PreviewState } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Processed } from "./processed";

/** How wide the picture is, in pixels: sharp on a card of 360 px on a 2x screen. Its box below has the shape of a tile, 16 to 10, so the live machine is as big as its picture. */
const WIDTH = 720;
/** How long the camera must rest before the first picture, and the longest wait for it, in milliseconds: it frames the machine again once its box has its size. */
const [RESTS, SETTLES] = [100, 600];

/** Lets the page draw first, so it stays quick while a picture is taken. */
const breath = () => new Promise<void>((done) => ("requestIdleCallback" in window ? requestIdleCallback(() => done(), { timeout: 200 }) : setTimeout(done, 30)));

/** Where the camera is once it rests. */
async function rested<Pose>(pose: () => Pose, cancelled: () => boolean): Promise<Pose | null> {
  const until = performance.now() + SETTLES;
  for (let [last, since] = ["", 0]; ; ) {
    await new Promise((done) => setTimeout(done, 20));
    if (cancelled()) return null;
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
 * The hidden 3D view: it stays mounted across consecutive jobs so it reuses one WebGL2 context,
 * `PMREMGenerator` and shader set. Each job gets a monotonic id checked after every `await`, and
 * consecutive jobs with the same `src` shoot immediately once placement and look settle instead of
 * waiting for a load event that will not fire.
 */
export function Photographer({ job, onShot }: { job: Job | null; onShot: (job: Job, picture: Blob | null) => void }) {
  const view = useRef<PreviewHandle>(null);
  const [held, setHeld] = useState<Job | null>(job);
  if (job && job !== held) setHeld(job);
  const shown = job ?? held;

  const onShotRef = useRef(onShot);
  useEffect(() => {
    onShotRef.current = onShot;
  }, [onShot]);

  const gone = useRef(false);
  const nextId = useRef(0);
  const startedId = useRef(0);
  const active = useRef<{ id: number; job: Job | null }>({ id: 0, job: null });
  const loaded = useRef<{ src: string; state: PreviewState }>({ src: "", state: "loading" });

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      nextId.current += 1;
      active.current = { id: nextId.current, job: null };
    };
  }, []);

  const capture = (id: number, target: Job, state: Exclude<PreviewState, "loading">) => {
    if (startedId.current === id) return;
    startedId.current = id;
    const stale = () => gone.current || active.current.id !== id;
    if (state === "failed") {
      if (!stale()) onShotRef.current(target, null);
      return;
    }
    void (async () => {
      const pose = await rested(() => view.current?.pose(), stale);
      if (stale()) return;
      await breath();
      if (stale()) return;
      // One that fails, such as when the browser has no memory left, must not keep the next machine waiting.
      const taken = pose ? await view.current?.snapshotBlob({ pose, at: 0 }, WIDTH / Math.min(devicePixelRatio, 2), "image/webp").catch(() => null) : null;
      if (!stale()) onShotRef.current(target, taken ?? null);
    })();
  };

  const captureLatest = useEffectEvent(capture);

  useEffect(() => {
    nextId.current += 1;
    const id = nextId.current;
    active.current = { id, job };
    if (!job) return;
    // Child effects on ModelPreview (setPlacement, setLight, setMaterials, and load-reset) commit before this effect.
    if (loaded.current.src === job.src && loaded.current.state !== "loading") {
      captureLatest(id, job, loaded.current.state);
    }
  }, [job]);

  if (!shown) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed top-0 -left-[10000px] h-[450px] w-[720px]">
      <ModelPreview
        ref={view}
        src={shown.src}
        label={t("machine.takingPictures")}
        dark={false}
        placement={shown.revision.placement}
        light={shown.look.light}
        materials={shown.look.materials}
        className="size-full"
        onState={(state) => {
          loaded.current = { src: shown.src, state };
          const current = active.current;
          if (state !== "loading" && current.job && current.job.src === shown.src) capture(current.id, current.job, state);
        }}
      />
    </div>
  );
}
