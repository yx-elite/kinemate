import { useEffect, useState } from "react";

/** Whether what draws this has been on the page for `ms`. What is costly to start waits for it, so going fast through a list starts none of them. */
export function useSettled(ms: number): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), ms);
    return () => clearTimeout(timer);
  }, [ms]);
  return settled;
}
