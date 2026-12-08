import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { JobFile, type JobKind, type Step } from "@kinemate/schema";
import { readFolder } from "./fs/read-folder.ts";
import { readJson } from "./fs/read-json.ts";
import { writeJsonSafely } from "./fs/write-json-safely.ts";
import { type HeldLock, LOCK_TIMING } from "./lock/lock.ts";
import { JOB_PREFIX, modulePaths } from "./paths.ts";

/** How often a job's helper raises its beat. */
export const JOB_BEAT_EVERY = 5_000;

export type JobBeat = {
  /** Writes the step that runs now into job.json. */
  step(step: Step): void;
  /** Stops beating. The job folder is deleted after this. */
  stop(): Promise<void>;
};

/**
 * Writes job.json into the job's `folder` now and raises its beat every `beatEvery` ms, in the
 * background, so teammates on other computers see the job and know it lives. A missed write is
 * fine: teammates wait two minutes before they say it stopped.
 */
export function startJobBeat(held: HeldLock, folder: string, kind: JobKind, beatEvery = JOB_BEAT_EVERY): JobBeat {
  const file = path.join(folder, "job.json");
  const job: JobFile = { format: 1, person: held.lock.builder, kind, startedAt: new Date().toISOString(), step: null, beat: 0 };
  const stopped = new AbortController();
  let writing = Promise.resolve();
  const write = () => {
    writing = writing.then(() => writeJsonSafely(file, JobFile, job).catch(() => undefined));
    return writing;
  };
  const running = (async () => {
    for (;;) {
      await write();
      try {
        // ref: false, so a beat never keeps the program running by itself.
        await sleep(beatEvery, undefined, { signal: stopped.signal, ref: false });
      } catch {
        return;
      }
      job.beat++;
    }
  })();
  return {
    step(step) {
      job.step = step;
      void write();
    },
    async stop() {
      stopped.abort();
      await running;
      await writing;
    },
  };
}

/** A job that another computer runs, as job.json shows it. `id` is its folder name. */
export type OtherJob = { id: string; revision: string; job: JobFile; stopped: boolean };

/**
 * Watches the running jobs of one module that other computers write, through their job.json.
 * A job counts as stopped once its beat has stood still for `staleAfter`, timed on this computer's
 * clock, the way the lock judges a heartbeat. So a wrong clock on the other computer never matters.
 * Keep one watch per module and check it again and again: it remembers what it saw.
 */
export function watchJobs(root: string, moduleId: string, { clock = Date.now, staleAfter = LOCK_TIMING.staleAfter } = {}) {
  const paths = modulePaths(root, moduleId);
  /** Each job's last beat, and since when it has stood still. */
  let seen = new Map<string, { beat: number; since: number }>();
  return {
    async check(): Promise<OtherJob[]> {
      const now = clock();
      const found: OtherJob[] = [];
      const next = new Map<string, { beat: number; since: number }>();
      for (const revision of await readFolder(paths.cache)) {
        if (!revision.isDirectory()) continue;
        const recipe = paths.revisionCache(revision.name).folder;
        for (const entry of await readFolder(recipe)) {
          if (!entry.isDirectory() || !entry.name.startsWith(JOB_PREFIX)) continue;
          const job = await readJson(path.join(recipe, entry.name, "job.json"), JobFile).catch(() => undefined);
          if (!job) continue;
          const id = `${revision.name}/${entry.name}`;
          const before = seen.get(id);
          const beat = before?.beat === job.beat ? before : { beat: job.beat, since: now };
          next.set(id, beat);
          found.push({ id, revision: revision.name, job, stopped: now - beat.since >= staleAfter });
        }
      }
      seen = next;
      return found;
    },
  };
}

export type JobWatch = ReturnType<typeof watchJobs>;
