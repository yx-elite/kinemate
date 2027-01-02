import { type Box, boxOfBlock, NO_PLAN, type Resolved, resolvePlan } from "@kinemate/make";
import type { PlanPart } from "@kinemate/schema";
import { expect, it } from "vitest";
import { pickPlan, placed, smallPlan } from "../../../../../packages/make/src/plan.test-data.ts";
import { OUT, standAt } from "../../../../../packages/viewer/src/make-build.ts";
import { buildOf, insertsOf, meets } from "./ways-in";

const small = placed(smallPlan());
const box = (from: Box["from"], to: Box["to"]): Box => ({ from, to });
const order = (machine: Resolved, hidden?: ReadonlySet<string>) => insertsOf(machine, hidden).flatMap(({ copies }) => copies.map(({ id }) => id));

it("says how far something goes until it meets another, and until it is past it", () => {
  const [a, b] = [box([0, 0, 0], [10, 10, 10]), box([0, 0, 30], [10, 10, 40])];
  const [from, to] = meets(a, b, [0, 0, 1])!;
  expect([Math.round(from), Math.round(to)]).toEqual([20, 40]);
  expect(meets(a, b, [1, 0, 0])).toBeNull();
  // Two that only touch don't meet.
  expect(meets(a, box([10, 0, 0], [20, 10, 10]), [0, 0, 1])).toBeNull();
});

it("puts every copy on once, after what it sits on, and the screws after what they hold", () => {
  const ids = order(small);
  const copies = small.parts.flatMap((part) => part.copies);
  expect([...ids].sort()).toEqual(copies.map(({ id }) => id).sort());
  for (const { id, on } of copies) if (on) expect(ids.indexOf(on), id).toBeLessThan(ids.indexOf(id));
  expect(ids.indexOf("cover#1")).toBeLessThan(ids.indexOf("screw#1"));
});

it("brings each part in along its joint", () => {
  const ways = new Map(insertsOf(small).flatMap(({ copies }) => copies.map(({ id, way, far }) => [id, { way, far }])));
  expect(ways.get("cover#1")).toMatchObject({ way: [0, 0, 1] });
  expect(ways.get("screw#1")).toMatchObject({ way: [0, 0, 1] });
  for (const { far } of ways.values()) expect(far).toBeGreaterThan(0);
});

it("puts a gusset into its corner between its bolts and their nuts", () => {
  const profile = (id: string, on: string): PlanPart => ({ id, name: id, kind: "bought", does: "Is there.", colour: "aluminium", stock: { item: "profile", with: { size: "40x40", length: 300 } }, places: [{ port: "start", on }] });
  const { machine } = resolvePlan({ ...NO_PLAN, parts: [profile("post", "ground"), profile("beam", "post.right")], screws: [{ id: "corner", bracket: "gusset", through: "beam", into: "post" }] });
  const inserts = insertsOf(machine!);
  expect(inserts.map(({ part }) => part).filter((part, k, all) => part !== all[k - 1])).toEqual(["post", "beam", "hammer_bolt", "gusset_40x40", "flange_nut_m8"]);
  for (const { copies } of inserts) for (const { far } of copies) expect(far).toBeGreaterThan(0);
  const [way] = inserts.find(({ part }) => part === "gusset_40x40")!.copies.map((copy) => copy.way.map(Math.abs));
  expect(way![0]).toBeCloseTo(way![2]!, 6);
});

it("lets no straight way end in something that stands there", () => {
  // A lid over the slide, which sits on the cover: the slide can't come from above any more.
  const shut: Resolved = { ...small, parts: small.parts.map((part) => (part.id === "base" ? { ...part, blocks: [...part.blocks, { shape: "box", from: [-500, -500, 400], to: [500, 500, 410] }] } : part)) };
  const far = Math.max(...insertsOf(shut).flatMap(({ copies }) => copies.filter(({ id }) => !id.startsWith("base")).map((copy) => copy.far)));
  const top = Math.max(...small.parts.filter(({ id }) => id !== "base").flatMap((part) => part.copies.map((copy) => copy.place[11] + part.box.to[2])));
  expect(far).toBeLessThan(400 - top + 400);
  expect(far).toBeGreaterThan(0);
});

it("leaves out what is hidden, and takes no time for it", () => {
  const all = buildOf(small, 100);
  const few = buildOf(small, 100, new Set(["screw"]));
  expect(few.entries.some(({ copy }) => copy.startsWith("screw"))).toBe(false);
  expect(few.entries.length).toBe(all.entries.length - 2);
  expect(few.long).toBeLessThanOrEqual(all.long);
});

it("is over in the time it has, and has words for each part as it comes", () => {
  const { entries, steps, long } = buildOf(small, 1);
  expect(long).toBeCloseTo(1);
  expect(Math.max(...entries.map(({ home }) => home))).toBeCloseTo(1);
  expect(steps.map(({ at }) => at)).toEqual([...steps.map(({ at }) => at)].sort((a, b) => a - b));
});

/** At `seconds`, the copies that stand in each other though they don't at home. */
function through(machine: Resolved, seconds: number): string[] {
  const now = new Float32Array(4);
  const entries = new Map(buildOf(machine, 100).entries.map((entry) => [entry.copy, entry]));
  const at = machine.parts.flatMap((part) =>
    part.copies.flatMap((copy) => {
      const entry = entries.get(copy.id)!;
      standAt(entry, seconds, false, now);
      if (now[1] === 0) return [];
      // These plans only stand parts upright, so a box stays one.
      return part.blocks.map((block) => {
        const { from, to } = boxOfBlock(block);
        const place = (v: Box["from"], out: number) => [0, 1, 2].map((i) => copy.place[i * 4]! * v[0] + copy.place[i * 4 + 1]! * v[1] + copy.place[i * 4 + 2]! * v[2] + copy.place[i * 4 + 3]! + entry.way[i]! * out);
        const boxAt = (out: number) => [place(from, out), place(to, out)].reduce((a, b) => [...a.map((x, i) => Math.min(x, b[i]!)), ...a.map((x, i) => Math.max(x, b[i]!))]);
        return { id: copy.id, home: boxAt(0), now: boxAt(now[OUT]!) };
      });
    }),
  );
  const meet = (a: number[], b: number[]) => [0, 1, 2].every((i) => a[i + 3]! - b[i]! > 0.5 && b[i + 3]! - a[i]! > 0.5);
  return at.flatMap((a, k) => at.slice(k + 1).filter((b) => a.id !== b.id && meet(a.now, b.now) && !meet(a.home, b.home)).map((b) => `${a.id} ${b.id} at ${seconds.toFixed(2)}`));
}

it("never has two parts go through each other on the way", () => {
  for (const machine of [small, placed(pickPlan())]) for (let at = 0; at < 6; at += 0.05) expect(through(machine, at)).toEqual([]);
});
