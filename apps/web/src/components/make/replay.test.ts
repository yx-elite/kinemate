import { NO_PLAN, type Resolved, resolvePlan } from "@kinemate/make";
import type { MakePlan, MakeStory } from "@kinemate/schema";
import { expect, it } from "vitest";
import { swingArm } from "../../../../../packages/make/src/concept/concept.test-data.ts";
import { stepOf } from "../../../../../packages/make/src/plan-change.ts";
import { smallPlan } from "../../../../../packages/make/src/plan.test-data.ts";
import { type ReplayWork, workOutReplay } from "./replay-work";
import { playedOf } from "./use-replay";

const full = smallPlan();
const machine = resolvePlan(full).machine as Resolved;
/** The same as the page gets it, in one go. */
function momentsOf(story: MakeStory, last: Resolved) {
  const work: ReplayWork = { drawn: [], build: null };
  for (const answer of workOutReplay({ story, last, hidden: new Set() })) {
    if ("drawn" in answer) work.drawn.push(answer.drawn);
    else work.build = answer.build;
  }
  return playedOf(story, last, work);
}
const first: MakePlan = { ...NO_PLAN, name: full.name, purpose: full.purpose, sizes: full.sizes, derived: full.derived, parts: full.parts.slice(0, 1) };

it("plays the plan step by step, then its blocks, then each part as it got real", () => {
  const { moments, starts, long, films, build } = momentsOf(
    {
      idea: null,
      plan: [{ at: 20, line: "The base", change: stepOf(NO_PLAN, first) }, { at: 60, line: "All of it", change: stepOf(first, full) }],
      parts: [{ at: 61, id: "screw" }, { at: 90, id: "base" }, { at: 91, id: "left_out_later" }],
    },
    machine,
  );
  expect(moments.slice(0, 5).map(({ machine, shows, words }) => [machine.parts.length, shows, words])).toEqual([
    [1, "sheet", "The base"],
    [4, "sheet", "All of it"],
    [4, "folds", "Plan in 3D"],
    [4, "parts", "Plan in 3D"],
    [4, "parts", "1 of 3: Base"],
  ]);
  expect(starts.slice(0, 4)).toEqual([0, 2, 4, 4.3]);
  expect(starts).toEqual([...starts].sort((a, b) => a - b));
  // What folds is the drawing that was there, and the parts come once it lies.
  expect(films).toBe(4);
  expect(moments[1]!.machine).toBe(machine);
  expect(long).toBeGreaterThan(films + build!.long);
});

it("shows only the drawings while no part was made", () => {
  const { moments, build } = momentsOf({ idea: null, plan: [{ at: 1, line: null, change: stepOf(NO_PLAN, full) }], parts: [] }, machine);
  expect([moments.map(({ shows }) => shows), build]).toEqual([["sheet"], null]);
});

it("takes about 20 s at most, however long the work was", () => {
  const steps = Array.from({ length: 12 }, () => ({ at: 1, line: "A step", change: stepOf(NO_PLAN, full) }));
  const { long } = momentsOf({ idea: null, plan: steps, parts: full.parts.map(({ id }) => ({ at: 1, id })) }, machine);
  expect(long).toBeLessThan(21);
});

it("begins with how it works, when the machine began with a concept", () => {
  const idea = swingArm();
  const { moments, starts } = momentsOf({ idea, plan: [{ at: 1, line: null, change: { sizes: full.sizes } }, { at: 20, line: "All of it", change: stepOf({ ...NO_PLAN, sizes: full.sizes }, full) }], parts: [] }, machine);
  expect(moments.map(({ idea, words }) => [idea?.id, words])).toEqual([["swing_arm", "Concept: Swing arm"], [undefined, "All of it"]]);
  expect(starts).toEqual([0, 5]);
});

it("plays the concept before the rest is worked out, in about the time all of it takes", () => {
  const story: MakeStory = { idea: swingArm(), plan: [{ at: 20, line: "All of it", change: stepOf(NO_PLAN, full) }], parts: [{ at: 21, id: "base" }] };
  const [soon, all] = [playedOf(story, machine, null), momentsOf(story, machine)];
  expect(soon.moments).toEqual(all.moments.slice(0, 1));
  expect(soon.long).toBeGreaterThanOrEqual(all.long);
  expect(soon.long - all.long).toBeLessThan(7);
});
