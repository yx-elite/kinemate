import { type Said, say } from "@kinemate/words";
import { DownloadError } from "@kinemate/workspace";

type Download = { done: number; controller: AbortController };
type Store = { downloads: Map<string, Download>; problems: Map<string, Said> };

/**
 * The downloads of one kind going on now, by id, and why the last one of each failed. The page asks for them again and again
 * while something downloads. Kept on globalThis under `kind`, because Next.js may load this file more than once.
 */
export function downloadsOf(kind: string) {
  const key = Symbol.for(`kinemate.${kind}-downloads`);
  const store = (): Store => ((globalThis as { [key]?: Store })[key] ??= { downloads: new Map(), problems: new Map() });
  return {
    /** How many bytes of `id` are here, or null when it doesn't download now. */
    done: (id: string): number | null => store().downloads.get(id)?.done ?? null,
    problem: (id: string): Said | undefined => store().problems.get(id),
    /** Starts `download`, and comes back at once. Starting one that already goes on changes nothing. */
    start(id: string, download: (options: { signal: AbortSignal; onProgress: (done: number) => void }) => Promise<void>): void {
      const { downloads, problems } = store();
      if (downloads.has(id)) return;
      problems.delete(id);
      const going: Download = { done: 0, controller: new AbortController() };
      downloads.set(id, going);
      download({ signal: going.controller.signal, onProgress: (done) => (going.done = done) })
        .catch((error: unknown) => {
          if (going.controller.signal.aborted) return;
          if (!(error instanceof DownloadError)) console.error(error);
          problems.set(id, error instanceof DownloadError ? error.said : say("errors.download.failed"));
        })
        .finally(() => {
          // After Cancel another one may stand in its place.
          if (downloads.get(id) === going) downloads.delete(id);
        });
    },
    /** Cancels the download of `id`, and forgets why the last one failed. False when there is none. It cleans up by itself, so the next one can start at once. */
    cancel(id: string): boolean {
      store().problems.delete(id);
      const going = store().downloads.get(id);
      going?.controller.abort();
      return store().downloads.delete(id);
    },
  };
}
