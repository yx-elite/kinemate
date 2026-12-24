import { useEffect, useRef } from "react";
import { api } from "@/lib/api";

/**
 * Holds the newest save to `path` until its request starts: it may still wait for its time, or for the save
 * before it. A window that closes is gone before that, so then it is sent at once.
 */
export function useUnsent(path: string) {
  const unsent = useRef<object>(undefined);
  useEffect(() => {
    const close = () => unsent.current && void api.postLast(path, unsent.current).catch(() => undefined);
    window.addEventListener("pagehide", close);
    return () => window.removeEventListener("pagehide", close);
  }, [path]);
  return {
    holds: (body: object) => void (unsent.current = body),
    /** The request of `body` starts. A newer one still waits. */
    starts: (body: object) => void (unsent.current === body && (unsent.current = undefined)),
  };
}
