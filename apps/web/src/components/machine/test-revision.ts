import type { Processed } from "./processed";

/** A minimal processed revision fixture shared by machine component unit tests. */
export const SAMPLE_REVISION: Processed = {
  id: "rev01",
  current: true,
  fileName: "m.step",
  bytes: 10,
  sha256: "a".repeat(64),
  importedAt: "2026-01-01T00:00:00Z",
  importedBy: { user: "u", computer: "c" },
  model: { madeAt: "2026-01-01T00:00:00Z", madeBy: { user: "u", computer: "c" }, shapes: 1 },
  parts: { placed: 1, skipped: 0, size: [100, 100, 100] },
  placement: { up: "z", front: "-y" },
};
