import { expect, it } from "vitest";
import { detailed } from "./detailed.ts";
import { smallPlan } from "./plan.test-data.ts";

it("counts a made part once it got more than its place, or screws, and a new one", () => {
  const layout = { ...smallPlan(), screws: [] };
  const change = (id: string, more: object) => ({ ...layout, parts: layout.parts.map((part) => (part.id === id ? { ...part, ...more } : part)) });
  expect([...detailed(layout, layout)]).toEqual([]);
  expect([...detailed(change("cover", { places: [] }), layout)]).toEqual([]);
  expect([...detailed(change("cover", { features: [{ kind: "edges", size: 1, which: "top" }] }), layout)]).toEqual(["cover"]);
  expect([...detailed({ ...layout, screws: [{ id: "down", thread: "M4", through: "cover#1.top", into: "base.top" }] }, layout)]).toEqual(["base", "cover"]);
  expect([...detailed({ ...layout, parts: [...layout.parts, { ...layout.parts[0]!, id: "rib" }] }, layout)]).toEqual(["rib"]);
});
