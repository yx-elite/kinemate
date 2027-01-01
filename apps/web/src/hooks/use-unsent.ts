import { useEffect, useRef } from "react";
import { api } from "@/lib/api";

/** How long a save is, in letters, before it is packed. Under the browser's 64 kB with room for letters of three bytes. */
const PACKED_FROM = 20_000;
/** `text` as gzip. */
const packed = (text: string) => new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).blob();

/**
 * Holds the newest save to `path` until its request starts: it may still wait for its time, or for the save
 * before it. A window that closes is gone before that, so then it is sent at once. The browser takes at most
 * 64 kB then, so a bigger save, such as a tour that hides hundreds of parts, is packed as soon as it is held: a
 * closing window has no time for that.
 */
export function useUnsent(path: string) {
  const unsent = useRef<{ body: object; text: string; packed?: Blob }>(undefined);
  useEffect(() => {
    const close = () => unsent.current && void api.postLast(path, unsent.current.packed ?? unsent.current.text).catch(() => undefined);
    window.addEventListener("pagehide", close);
    return () => window.removeEventListener("pagehide", close);
  }, [path]);
  return {
    holds: (body: object) => {
      const save: NonNullable<typeof unsent.current> = { body, text: JSON.stringify(body) };
      unsent.current = save;
      if (save.text.length > PACKED_FROM) void packed(save.text).then((blob) => (save.packed = blob), () => undefined);
    },
    /** The request of `body` starts. A newer one still waits. */
    starts: (body: object) => void (unsent.current?.body === body && (unsent.current = undefined)),
    /** Nothing waits any more. */
    clear: () => void (unsent.current = undefined),
  };
}
