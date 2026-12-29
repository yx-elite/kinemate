import { randomUUID } from "node:crypto";
import { CRASHED, estimateStep, type JobEnd, type ProgressMessage, runRevisionJob } from "@kinemate/geometry";
import { type JobKind, ModuleFile, type ModuleJob, type Person, shownName } from "@kinemate/schema";
import { aboutModuleNow, type CacheKind, currentPerson, type HeldLock, inWords, isSamePerson, type JobWatch, modulePaths, readCache, readJson, readRevision, watchJobs } from "@kinemate/workspace";
import { type Said, say, told } from "@kinemate/words";
import { type ModuleRef, moduleKey } from "./module-ref";

/**
 * Scans are quick and small, so they all run at once. Heavy jobs, such as reading the shapes, use
 * many gigabytes, so this computer runs one at a time.
 */
const LANES = { quick: Infinity, heavy: 1 };
type Lane = keyof typeof LANES;
/**
 * The lane of each job, the cache files that show it is done, and the job of the same revision it
 * waits for. Processing waits for the scan, so the parts tree shows first, and the two never read
 * one STEP file at the same time.
 */
const KINDS = {
  scan: { lane: "quick", caches: ["tree"], after: null },
  process: { lane: "heavy", caches: ["parts", "model"], after: "scan" },
} as const satisfies Record<JobKind, { lane: Lane; caches: readonly CacheKind[]; after: JobKind | null }>;
/** How often the helper looks for other computers' jobs on the disk, in ms. */
const LOOK_ELSEWHERE_EVERY = 1_000;

/** Runs the work of one job. Aborting `signal` must stop it, and it then ends "cancelled". */
export type JobWork = (signal: AbortSignal, onMessage: (message: ProgressMessage) => void) => Promise<JobEnd>;

/** How a job ended. A job that threw, such as after a takeover, fails with any `KinemateError` code. */
type Ended = JobEnd | { state: "failed"; code: string; said: Said; log: string[] };

/**
 * Failures that come back the same on every try, until the file or this computer changes: the file
 * isn't STEP or lists no parts, OpenCascade can't read it or finds no solid in it, it needs more memory than this
 * computer has, or the workspace's copy isn't the imported file.
 */
const LASTING: ReadonlySet<string> = new Set<Extract<JobEnd, { state: "failed" }>["code"] | "STEP_CHANGED">(["NOT_STEP", "NO_PARTS", "READ_FAILED", "NO_SOLIDS", "TOO_BIG", "STEP_CHANGED"]);

/**
 * A job in the queue. `bytes` is the size of the STEP file it reads now, the whole file or a
 * piece, and `reopen` says the running "read" opens the fast reopen copy, both for the estimate.
 * `started` and `stepStarted` are times on this computer's clock, in ms. `moduleMadeAt` says which module
 * it is of: another one may take its folder later.
 */
type Job = Pick<ModuleJob, "id" | "kind" | "revision" | "state" | "step" | "count" | "pieces"> & {
  module: string;
  moduleMadeAt?: string;
  error: { code: string; said: Said; log: string[] } | null;
  bytes: number;
  work: JobWork;
  stop: AbortController;
  started?: number;
  stepStarted?: number;
  reopen?: boolean;
  ended?: Promise<void>;
};

/**
 * What the job queue keeps: its jobs, and per module the watch of other computers' jobs, which
 * remembers each job's beat, and its last look.
 */
type JobsKept = { jobs: Job[]; watches: Map<string, { watch: JobWatch; looked: number; found: Promise<ModuleJob[]> }> };

export type Jobs = ReturnType<typeof createJobs>;

/**
 * The job queue of one helper process. Jobs start in the order they were asked for, as soon as
 * their lane has room and the job they wait for has ended. A finished or cancelled job leaves the
 * list. A failed one stays, so its screen can say why, until it is asked for again.
 */
export function createJobs({ clock = Date.now, you = currentPerson(), kept = { jobs: [], watches: new Map() } }: { clock?: () => number; you?: Person; kept?: JobsKept } = {}) {
  const { jobs, watches } = kept;

  function startWhatFits() {
    for (const job of jobs) {
      const { lane, after } = KINDS[job.kind];
      const running = jobs.filter((other) => KINDS[other.kind].lane === lane && other.state === "running").length;
      const waitsFor = jobs.some((other) => other.module === job.module && other.revision === job.revision && other.kind === after && other.state !== "failed");
      if (job.state === "waiting" && running < LANES[lane] && !waitsFor) job.ended = run(job);
    }
  }

  async function run(job: Job): Promise<void> {
    job.state = "running";
    job.started = clock();
    const end: Ended = await job.work(job.stop.signal, (message) => showProgress(job, message, clock())).catch(failure);
    if (end.state === "failed" && !job.stop.signal.aborted) {
      job.state = "failed";
      job.error = { code: end.code, said: end.said, log: end.log };
    } else {
      remove(job);
    }
    startWhatFits();
  }

  function remove(job: Job) {
    const at = jobs.indexOf(job);
    if (at >= 0) jobs.splice(at, 1);
  }

  /** The job `kind` of the module's revision `revision` in the queue, if any. */
  const sameJob = (module: ModuleRef, kind: JobKind, revision: string) => jobs.find((other) => other.module === moduleKey(module) && other.kind === kind && other.revision === revision);

  /** Queues a job, unless the same one is waiting or running. A failed one is tried again. Gives its id. */
  function add(module: ModuleRef, job: { kind: JobKind; revision: string; bytes?: number; moduleMadeAt?: string; work: JobWork }): string {
    const key = moduleKey(module);
    const same = sameJob(module, job.kind, job.revision);
    if (same && same.state !== "failed") return same.id;
    if (same) remove(same);
    const id = randomUUID();
    jobs.push({ ...job, bytes: job.bytes ?? 0, pieces: null, id, module: key, state: "waiting", step: null, count: null, error: null, stop: new AbortController() });
    startWhatFits();
    return id;
  }

  async function cancel(job: Job): Promise<void> {
    job.stop.abort();
    if (job.state === "running") await job.ended;
    else remove(job);
  }

  const ofModule = (module: ModuleRef) => jobs.filter((job) => job.module === moduleKey(module));

  /**
   * Drops the failed jobs of a module that was deleted by hand or on another computer, once another was made in
   * its folder: the new one's files may have the same names. Only a failed job stays, so only then the disk is asked.
   */
  async function dropOfOldModule(module: ModuleRef): Promise<void> {
    const failed = ofModule(module).filter((job) => job.state === "failed");
    if (failed.length === 0) return;
    const about = await aboutModuleNow(module.root, module.moduleId);
    for (const job of failed) if (!about(job)) remove(job);
  }

  /**
   * The jobs of the module that other computers run, from their job.json. A job of yours here is in
   * the queue instead. Screens ask four times a second while a job runs, but this looks on the disk,
   * which may be a slow network drive, at most once every LOOK_ELSEWHERE_EVERY.
   */
  function elsewhere(module: ModuleRef): Promise<ModuleJob[]> {
    const key = moduleKey(module);
    const now = clock();
    const known = watches.get(key);
    if (known && now - known.looked < LOOK_ELSEWHERE_EVERY) return known.found;
    const watch = known?.watch ?? watchJobs(module.root, module.moduleId, { clock });
    const found = look(watch);
    watches.set(key, { watch, looked: now, found });
    return found;
  }

  async function look(watch: JobWatch): Promise<ModuleJob[]> {
    const others = (await watch.check()).filter(({ job }) => !isSamePerson(job.person, you));
    return others.map(({ id, revision, job, stopped }) => ({
      id,
      kind: job.kind,
      revision,
      state: stopped ? "failed" : "running",
      step: job.step,
      count: null,
      progress: null,
      secondsLeft: null,
      seconds: null,
      elsewhere: job.person,
      error: stopped ? { code: "STOPPED_ELSEWHERE", message: told(say("jobs.stoppedElsewhere", { person: shownName(job.person) })), log: [] } : null,
      pieces: null,
    }));
  }

  return {
    add,

    /**
     * Runs job `kind` on revision `revisionId`, unless its result is already saved or the same job
     * is on its way: "scan" makes the parts tree, "process" the part list and the 3D files. A failure
     * of the job whose result is saved by now goes, so Try again on it never does nothing.
     * `byItself`: Kinemate asks, not a person, such as when you start building. A failure that would
     * only come back then stays, until a person presses Try again.
     */
    async start(held: HeldLock, revisionId: string, kind: JobKind, { byItself = false } = {}): Promise<void> {
      await dropOfOldModule(held);
      const failed = sameJob(held, kind, revisionId);
      const saved = await Promise.all(KINDS[kind].caches.map((cache) => readCache(held.root, held.moduleId, revisionId, cache)));
      if (saved.every(Boolean)) {
        if (failed?.state === "failed") remove(failed);
        return;
      }
      if (byItself && failed?.error && LASTING.has(failed.error.code)) return;
      const [revision, moduleMadeAt] = await Promise.all([readRevision(held.root, held.moduleId, revisionId), madeAt(held)]);
      const work: JobWork = (signal, onMessage) => runRevisionJob(held, revisionId, kind, { signal, onMessage });
      add(held, { kind, revision: revisionId, bytes: revision?.bytes, moduleMadeAt, work });
    },

    /** The module's jobs on this computer, in the order they were asked for, then those other computers run. */
    async list(module: ModuleRef): Promise<ModuleJob[]> {
      await dropOfOldModule(module);
      const now = clock();
      const here = ofModule(module).map((job) => shown(job, now));
      return [...here, ...(await elsewhere(module))];
    },

    /** Stops job `id` of the module, and waits until its worker has ended. */
    cancel: async (module: ModuleRef, id: string) => {
      const job = ofModule(module).find((candidate) => candidate.id === id);
      if (job) await cancel(job);
    },

    /** Stops every job of the module, such as when you stop building it. A failed one stays, so its row still says why. */
    cancelModule: async (module: ModuleRef) => {
      await Promise.all(ofModule(module).filter((job) => job.state !== "failed").map(cancel));
    },

    /** Drops every job of a deleted module, also a failed one: a new module may get its folder, and its files the same names. */
    forgetModule: async (module: ModuleRef) => {
      await Promise.all(ofModule(module).map(cancel));
    },

    /** True while a job of this helper runs or waits. */
    busy: () => jobs.some((job) => job.state !== "failed"),

    /** Stops every job. For when the helper quits. */
    stopAll: async () => {
      await Promise.all([...jobs].map(cancel));
    },
  };
}

/** When the module in the folder now was made, or undefined when nobody can tell. */
const madeAt = ({ root, moduleId }: ModuleRef) => readJson(modulePaths(root, moduleId).file, ModuleFile).then((module) => module?.createdAt, () => undefined);

function showProgress(job: Job, message: ProgressMessage, now: number) {
  if (message.type === "step") {
    job.step = message.step;
    job.stepStarted = now;
    job.reopen = message.reopen;
    job.count = null;
  } else if (message.type === "count") {
    job.count = { done: message.done, total: message.total };
  } else if (message.type === "plan") {
    job.pieces = message.mode === "pieces" ? { needs: message.needs, has: message.has, piece: null } : null;
  } else if (message.type === "piece" && job.pieces) {
    job.pieces = { ...job.pieces, piece: { done: message.done, total: message.total } };
    job.bytes = message.bytes;
  }
}

/** A job as the screens show it: real counts where the worker counts, and an estimate where it can't. */
function shown({ id, kind, revision, state, step, count, error, bytes, started, stepStarted, reopen, pieces }: Job, now: number): ModuleJob {
  const estimate = step && stepStarted !== undefined ? estimateStep(step, bytes, (now - stepStarted) / 1000, { reopen }) : undefined;
  const progress = count && count.total > 0 ? count.done / count.total : (estimate?.progress ?? null);
  const seconds = started === undefined || state !== "running" ? null : (now - started) / 1000;
  return { id, kind, revision, state, step, count, progress, secondsLeft: estimate?.secondsLeft ?? null, seconds, elsewhere: null, error: error && { code: error.code, message: told(error.said), log: error.log }, pieces };
}

/** A job that threw, such as after a takeover, fails with the reason a person can read. */
function failure(error: unknown): Ended {
  const known = inWords(error);
  if (known) return { state: "failed", code: known.code, said: known.said, log: [] };
  console.error("A Kinemate job failed:", error);
  return { state: "failed", code: "CRASHED", said: CRASHED, log: [String(error)] };
}

const KEY = Symbol.for("kinemate.jobs.kept");

/** The job queue made by this copy of the file. */
let made: Jobs | undefined;

/** The job queue of this helper process. What it keeps lives on globalThis, like the builders' locks (see `helperBuilders`). */
export function helperJobs(): Jobs {
  const store = globalThis as { [KEY]?: JobsKept };
  store[KEY] ??= { jobs: [], watches: new Map() };
  made ??= createJobs({ kept: store[KEY] });
  return made;
}
