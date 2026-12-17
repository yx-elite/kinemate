import { useEffect, useRef } from "react";

/** One for each kind of edit this page saves in the module's files. */
const edits = new Set<() => Promise<unknown>>();

/**
 * Lets a version wait for this kind of edit. `landed` sends what still waits to be sent, such as a
 * choice saved shortly after you stop, and settles once every save sent so far was answered.
 */
export function useLandsBeforeVersion(landed: () => Promise<unknown>) {
  const latest = useRef(landed);
  useEffect(() => {
    latest.current = landed;
  });
  useEffect(() => {
    const call = () => latest.current();
    edits.add(call);
    return () => {
      // Leaving the page sends what waits: a version or a restore made right after still waits for it.
      edits.delete(call);
      const sent = latest.current().catch(() => undefined);
      const landed = () => sent;
      edits.add(landed);
      void sent.then(() => edits.delete(landed));
    };
  }, []);
}

/** Settles once every edit made on this page so far was saved, or failed. A version saved then keeps them all. */
export async function editsLanded(): Promise<void> {
  await Promise.allSettled([...edits].map((landed) => landed()));
}
