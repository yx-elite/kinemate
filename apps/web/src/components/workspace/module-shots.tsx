"use client";

import { type ModuleSummary, RevisionRow } from "@kinemate/schema";
import { ModelPreview, type PreviewHandle } from "@kinemate/viewer";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { useDark } from "@/hooks/use-dark";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { isProcessed, type Processed } from "./module-preview";

/** A still of a module's machine, or null when it has none to show, such as before its STEP file is processed. */
type Shot = string | null;

/** Stills already taken in this tab, so going back to the Overview shows them at once. */
const taken = new Map<string, Shot>();

/** How long the machine stands still after it is drawn, so the framing has settled before the still is taken. */
const SETTLE_MS = 400;

type Job = { key: string; src: string; revision: Processed };

/**
 * A still picture of each module's machine, for its card. One hidden 3D view draws the modules one
 * after another and keeps each as a picture, because a browser runs only a few 3D views at once.
 * `shotOf` is undefined while a module waits its turn. `maker` is the hidden view: render it once.
 */
export function useModuleShots(workspaceId: string, modules: ModuleSummary[]): { shotOf: (module: ModuleSummary) => Shot | undefined; maker: ReactNode } {
  const dark = useDark();
  const keyOf = (module: ModuleSummary) => `${workspaceId}/${module.id}/${module.updatedAt}/${dark ? "dark" : "light"}`;
  // A copy in state, so the page draws again when a picture arrives. The shared map outlives the page.
  const [shots, setShots] = useState(() => new Map(taken));
  const keep = (key: string, shot: Shot) => {
    taken.set(key, shot);
    setShots(new Map(taken));
  };

  // A module with no STEP file yet has no machine to show, so it never waits for a turn.
  const shotOf = (module: ModuleSummary) => (module.latestRevision ? shots.get(keyOf(module)) : null);
  const next = modules.find((module) => shotOf(module) === undefined);
  const nextKey = next ? keyOf(next) : null;
  const [job, setJob] = useState<Job | null>(null);

  useEffect(() => {
    if (!next || !nextKey) return;
    let gone = false;
    api.get(moduleApi(workspaceId, next.id, "revisions"), z.array(RevisionRow)).then(
      (revisions) => {
        if (gone) return;
        const shown = revisions.find(isProcessed);
        if (!shown) return keep(nextKey, null);
        const src = `/api/${moduleApi(workspaceId, next.id, `revisions/${shown.id}/model/model-far.glb`)}?made=${encodeURIComponent(shown.model.madeAt)}`;
        setJob({ key: nextKey, src, revision: shown });
      },
      () => !gone && keep(nextKey, null),
    );
    return () => {
      gone = true;
    };
  }, [nextKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const maker = job && job.key === nextKey ? <ShotMaker key={job.key} job={job} dark={dark} onShot={(shot) => keep(job.key, shot)} /> : null;
  return { shotOf, maker };
}

/** The hidden 3D view: it draws one machine, waits for it to settle, and hands back its picture. */
function ShotMaker({ job, dark, onShot }: { job: Job; dark: boolean; onShot: (shot: Shot) => void }) {
  const view = useRef<PreviewHandle>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div aria-hidden className="pointer-events-none fixed top-0 -left-[10000px] h-[360px] w-[640px]">
      <ModelPreview
        ref={view}
        src={job.src}
        label="Taking a picture of the machine"
        dark={dark}
        placement={job.revision.placement}
        className="size-full"
        onState={(state) => {
          // The view tells its state again on every draw of this card, so the picture is taken once.
          if (timer.current !== undefined || state === "loading") return;
          if (state === "failed") return onShot(null);
          timer.current = setTimeout(() => onShot(view.current?.snapshot() || null), SETTLE_MS);
        }}
      />
    </div>
  );
}
