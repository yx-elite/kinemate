import type { RevisionRow } from "@kinemate/schema";
import { expect, it } from "vitest";
import { shownOf } from "./processed";

const person = { user: "Engineer A", computer: "Computer A" };
const at = "2026-12-01T08:00:00.000Z";
const row = (id: string, { current = false, processed = true }: { current?: boolean; processed?: boolean } = {}): RevisionRow => ({
  ...{ id, current, fileName: `${id}.step`, bytes: 1, sha256: "a".repeat(64), importedAt: at, importedBy: person },
  placement: { up: "z", front: "-y" },
  parts: processed ? { placed: 1, skipped: 0, size: null } : null,
  model: processed ? { shapes: 1, madeAt: at, madeBy: person } : null,
});

it("shows the STEP file the module is on, also an older one a restore brought back", () => {
  expect(shownOf([row("rev02", { current: true }), row("rev01")])?.id).toBe("rev02");
  expect(shownOf([row("rev02"), row("rev01", { current: true })])?.id).toBe("rev01");
});

it("shows the newest processed one while the one the module is on has no 3D model yet, and nothing when none has", () => {
  expect(shownOf([row("rev03", { current: true, processed: false }), row("rev02"), row("rev01")])?.id).toBe("rev02");
  expect(shownOf([row("rev01", { current: true, processed: false })])).toBeNull();
});
