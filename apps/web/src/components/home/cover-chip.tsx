import { useMemo } from "react";
import { coverImage, coverOf } from "@/lib/cover";

/** A workspace's own soft colours as a small chip, on the tabs of its modules in the desktop app. */
export function CoverChip({ id }: { id: string }) {
  const image = useMemo(() => coverImage(coverOf(id)), [id]);
  return <span aria-hidden className="tab-cover size-3.5 shrink-0 dark:brightness-82 dark:saturate-90" style={{ backgroundImage: image }} />;
}
