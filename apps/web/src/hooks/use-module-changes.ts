"use client";

import { useEffect, useState } from "react";
import { onModuleChanged } from "@/lib/module-signals";

/** Counts the builder's changes while you watch: put it in the deps of a read that must follow them. */
export function useModuleChanges(): number {
  const [changes, setChanges] = useState(0);
  useEffect(() => onModuleChanged(() => setChanges((count) => count + 1)), []);
  return changes;
}
