"use client";

import { type JobKind, ModuleJob } from "@kinemate/schema";
import { useTransition, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";

/**
 * While a job runs the screen asks four times a second: a scan often ends in under a second, and
 * its tree should show at once. The helper answers from its memory, and looks on the disk for
 * teammates' jobs at most once a second, so asking is cheap. Otherwise less often, which is still
 * enough to see a teammate's job start.
 */
const ASK_WHILE_RUNNING = 250;
const ASK_OTHERWISE = 3_000;

export const isLive = (job: ModuleJob) => job.state === "running" || job.state === "waiting";

/** The job a revision shows: a running one first, then a failed one. */
export function revisionJob(jobs: ModuleJob[], revision: string): ModuleJob | undefined {
  const own = jobs.filter((job) => job.revision === revision);
  return own.find(isLive) ?? own.find((job) => job.state === "failed");
}

/**
 * The module's jobs, here and on teammates' computers, read again and again while the screen
 * shows. `onRead` hears every new list, such as to read what a finished job made. A failed read
 * keeps what is shown; the next one tries again.
 */
export function useModuleJobs(workspaceId: string, moduleId: string, onRead?: (jobs: ModuleJob[]) => Promise<void> | void) {
  const [jobs, setJobs] = useState<ModuleJob[]>([]);
  const [busy, startTransition] = useTransition();
  const path = moduleApi(workspaceId, moduleId, "jobs");

  const read = async () => {
    try {
      const list = await api.get(path, z.array(ModuleJob));
      setJobs(list);
      await onRead?.(list);
    } catch {}
  };
  useReadWhileShown(read, jobs.some(isLive) ? ASK_WHILE_RUNNING : ASK_OTHERWISE);

  const act = (work: () => Promise<unknown>) =>
    startTransition(async () => {
      try {
        await work();
      } catch (failure) {
        toast.error((failure as Error).message);
      }
      await read();
    });

  return {
    jobs,
    busy,
    /** Reads the jobs now, such as right after an import queued new ones. */
    read,
    /** Runs job `kind` on `revision`, for this window, which must build. */
    start: (kind: JobKind, revision: string) => act(() => api.post(path, z.array(ModuleJob), { window: windowId(), revision, kind })),
    /** Cancels job `id`. Answers once its worker has ended. */
    cancel: (id: string) => act(() => api.delete(path, { window: windowId(), job: id })),
  };
}
