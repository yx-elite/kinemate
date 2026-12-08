import { randomUUID } from "node:crypto";
import { type JobEnd, type ProgressMessage, scanRevision } from "@kinemate/geometry";
import type { JobKind, ModuleJob } from "@kinemate/schema";
import { type HeldLock, KinemateError, readCache } from "@kinemate/workspace";
import type { ModuleRef } from "./module-ref";

/**
 * Scans are quick and small, so they all run at once. Heavy jobs, such as reading the shapes, use
 * many gigabytes, so this computer runs one at a time.
 */
const LANES = { quick: Infinity, heavy: 1 };
export type Lane = keyof typeof LANES;

/** Runs the work of one job. Aborting `signal` must stop it, and it then ends "cancelled". */
export type JobWork = (signal: AbortSignal, onMessage: (message: ProgressMessage) => void) => Promise<JobEnd>;

/** How a job ended. A job that threw, such as after a takeover, fails with any `KinemateError` code. */
type Ended = JobEnd | { state: "failed"; code: string; message: string; log: string[] };

type Job = ModuleJob & { module: string; lane: Lane; work: JobWork; stop: AbortController; ended?: Promise<void> };

export type Jobs = ReturnType<typeof createJobs>;

/**
 * The job queue of one helper process. Jobs start in the order they were asked for, as soon as
 * their lane has room. A finished or cancelled job leaves the list. A failed one stays, so its
 * screen can say why, until it is asked for again.
 */
export function createJobs() {
  const jobs: Job[] = [];
  const keyOf = ({ root, moduleId }: ModuleRef) => JSON.stringify([root, moduleId]);

  function startWhatFits() {
    for (const job of jobs) {
      const running = jobs.filter((other) => other.lane === job.lane && other.state === "running").length;
      if (job.state === "waiting" && running < LANES[job.lane]) job.ended = run(job);
    }
  }

  async function run(job: Job): Promise<void> {
    job.state = "running";
    const end: Ended = await job.work(job.stop.signal, (message) => showProgress(job, message)).catch(failure);
    if (end.state === "failed" && !job.stop.signal.aborted) {
      job.state = "failed";
      job.error = { code: end.code, message: end.message, log: end.log };
    } else {
      remove(job);
    }
    startWhatFits();
  }

  function remove(job: Job) {
    const at = jobs.indexOf(job);
    if (at >= 0) jobs.splice(at, 1);
  }

  /** Queues a job, unless the same one is waiting or running. A failed one is tried again. Gives its id. */
  function add(module: ModuleRef, job: { kind: JobKind; revision: string; lane: Lane; work: JobWork }): string {
    const key = keyOf(module);
    const same = jobs.find((other) => other.module === key && other.kind === job.kind && other.revision === job.revision);
    if (same && same.state !== "failed") return same.id;
    if (same) remove(same);
    const id = randomUUID();
    jobs.push({ ...job, id, module: key, state: "waiting", step: null, count: null, error: null, stop: new AbortController() });
    startWhatFits();
    return id;
  }

  async function cancel(job: Job): Promise<void> {
    job.stop.abort();
    if (job.state === "running") await job.ended;
    else remove(job);
  }

  const ofModule = (module: ModuleRef) => jobs.filter((job) => job.module === keyOf(module));

  return {
    add,

    /** Makes the parts tree of revision `revisionId`, unless it has one or a scan of it is on its way. */
    async scan(held: HeldLock, revisionId: string): Promise<void> {
      if (await readCache(held.root, held.moduleId, revisionId, "tree")) return;
      add(held, { kind: "scan", revision: revisionId, lane: "quick", work: (signal, onMessage) => scanRevision(held, revisionId, { signal, onMessage }) });
    },

    /** The module's jobs, in the order they were asked for. */
    list: (module: ModuleRef): ModuleJob[] =>
      ofModule(module).map(({ id, kind, revision, state, step, count, error }) => ({ id, kind, revision, state, step, count, error })),

    /** Stops job `id` of the module, and waits until its worker has ended. */
    cancel: async (module: ModuleRef, id: string) => {
      const job = ofModule(module).find((candidate) => candidate.id === id);
      if (job) await cancel(job);
    },

    /** Stops every job of the module, such as when you stop building it. */
    cancelModule: async (module: ModuleRef) => {
      await Promise.all(ofModule(module).map(cancel));
    },

    /** Stops every job. For when the helper quits. */
    stopAll: async () => {
      await Promise.all([...jobs].map(cancel));
    },
  };
}

function showProgress(job: Job, message: ProgressMessage) {
  if (message.type === "step") {
    job.step = message.step;
    job.count = null;
  } else if (message.type === "count") {
    job.count = { done: message.done, total: message.total };
  }
}

/** A job that threw, such as after a takeover, fails with the reason a person can read. */
function failure(error: unknown): Ended {
  if (error instanceof KinemateError) return { state: "failed", code: error.code, message: error.message, log: [] };
  console.error("A Kinemate job failed:", error);
  return { state: "failed", code: "CRASHED", message: "Processing stopped unexpectedly. Try again, or send the details to the Kinemate team.", log: [String(error)] };
}

const KEY = Symbol.for("kinemate.jobs");

/** The one job queue of this helper process. It lives on globalThis, like the builder registry. */
export function helperJobs(): Jobs {
  const store = globalThis as { [KEY]?: Jobs };
  store[KEY] ??= createJobs();
  return store[KEY];
}
