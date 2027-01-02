/** Work that runs beside the page. Every job has a number, and its answers say it again. */
type Numbered = { n: number };

/**
 * Gives a worker one job at a time. While it works only the last job waits, so something that changes with every picture never makes a queue. `tell` hears each
 * answer with its job, and says whether it was the last one of it.
 */
export function createDesk<Job extends Numbered, Answer extends Numbered>(worker: Pick<Worker, "postMessage" | "addEventListener" | "terminate">, tell: (answer: Answer, job: Job) => boolean) {
  let [n, busy, next]: [number, Job | null, Job | null] = [0, null, null];
  const start = (job: Job | null) => {
    busy = job;
    next = null;
    if (job) worker.postMessage(job);
  };
  worker.addEventListener("message", ({ data }: MessageEvent<Answer>) => {
    if (busy && data.n === busy.n && tell(data, busy)) start(next);
  });
  return {
    ask(asked: Omit<Job, "n">) {
      const job = { ...asked, n: ++n } as Job;
      if (busy) next = job;
      else start(job);
    },
    end: () => worker.terminate(),
  };
}
export type Desk<Job extends Numbered> = { ask(job: Omit<Job, "n">): void; end(): void };
