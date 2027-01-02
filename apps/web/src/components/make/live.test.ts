import { expect, it } from "vitest";
import { placed, smallPlan } from "../../../../../packages/make/src/plan.test-data.ts";
import { type Change, leavesAt, type Live, nextLive, type Seen, settled, type Stands, stillAt } from "./live";

const machine = placed(smallPlan());
const copies = machine.parts.flatMap((part) => part.copies.map(({ id }) => id));
const isSmall = (copy: string) => copy.startsWith("screw");
const all = (stands: Stands, but: Record<string, Partial<Seen>> = {}) => new Map(machine.parts.flatMap((part) => part.copies.map(({ id, place }): [string, Seen] => [id, { stands, place, shape: part.id, small: isSmall(id), ...but[id] }])));
const next = (was: Live | null, seen: ReadonlyMap<string, Seen>, now: number, change: Change = "out") => nextLive(was, machine, seen, change, now);
const [base, ...rest] = copies as [string, ...string[]];
const screw = copies.find(isSmall)!;
const real = { stands: "real" } as const;

it("shows the present state at once when the page just came", () => {
  const live = next(null, all("outline", { [base]: real }), 0);
  expect(live.entries.has(base)).toBe(false);
  expect([...live.entries.keys()].sort()).toEqual([...rest].sort());
  expect(stillAt(live)).toBe(0);
});

it("turns the draft into outlines, and each part comes when it is done", () => {
  const draft = next(null, all("block"), 0);
  expect(draft.entries.size).toBe(0);
  const waits = next(draft, all("outline"), 1);
  expect([...waits.entries.values()].every(({ out, home }) => out!.from === 1 && home === Infinity)).toBe(true);
  const one = next(settled(waits, 2), all("outline", { [base]: real }), 5);
  const entry = one.entries.get(base)!;
  expect(entry.from).toBe(5);
  expect(entry.far).toBeGreaterThan(0);
  expect(settled(one, entry.home).entries.has(base)).toBe(false);
  // The others wait on, and nothing of them moves.
  expect(stillAt(one)).toBe(entry.home);
});

it("keeps a screw back until what it holds is there", () => {
  const waits = next(null, all("outline", { [base]: real }), 0);
  const early = next(waits, all("outline", { [base]: real, [screw]: real }), 1);
  expect([early.seen.get(screw)!.stands, early.entries.get(screw)!.home]).toEqual(["outline", Infinity]);
  const whole = next(early, all("real"), 2);
  expect(whole.entries.get(screw)!.slides).toBeGreaterThan(whole.entries.get("cover#1")!.slides);
});

it("plans those that haven't started anew with the ones that came since, and never turns one back", () => {
  const first = next(next(null, all("outline"), 0), all("real"), 1);
  const at = 1.1;
  const again = next(first, all("real"), at);
  for (const [copy, entry] of first.entries) if (entry.from <= at) expect(again.entries.get(copy)).toEqual(entry);
  else expect(again.entries.get(copy)!.from).toBeGreaterThanOrEqual(at);
  expect(stillAt(again)).toBeLessThan(at + 6);
});

it("takes a changed part out, after its screws, and brings it back once it is made again", () => {
  const whole = next(null, all("real"), 0);
  const out = next(whole, all("real", { "cover#1": { stands: "outline" } }), 1);
  const [cover, held] = [out.entries.get("cover#1")!, out.entries.get(screw)!];
  // The slide stands on it, so it has no way out and fades at its place.
  expect(cover.out!.far).toBe(0);
  expect(cover.out!.from).toBeGreaterThanOrEqual(held.out!.gone);
  expect([...leavesAt(out, 1.1)].sort()).toEqual(copies.filter((id) => id === "cover#1" || isSmall(id)).sort());
  // Nothing else moves, and the screws wait with it.
  expect(out.entries.has(base)).toBe(false);
  expect(out.seen.get(screw)!.stands).toBe("outline");
  // Made again before it is all the way out: it goes on out first.
  const back = next(out, all("real", { "cover#1": { stands: "real", shape: "another" } }), 1.2);
  const entry = back.entries.get("cover#1")!;
  expect(entry.out).toEqual(cover.out);
  expect(entry.from).toBeGreaterThanOrEqual(cover.out!.hidden);
  expect(back.entries.get(screw)!.slides).toBeGreaterThan(entry.slides);
});

it("has a part that follows another one glide, also from the middle of a glide, and a size that is pulled moves at once", () => {
  const whole = next(null, all("real"), 0);
  const at = (x: number) => {
    const place = [...whole.seen.get("cover#1")!.place] as unknown as Seen["place"];
    (place as unknown as number[])[3]! += x;
    return all("real", { "cover#1": { place } });
  };
  const one = next(whole, at(10), 1);
  expect(one.entries.get("cover#1")).toMatchObject({ glides: true, way: [-1, 0, 0], far: 10 });
  const back = next(one, at(0), 1);
  expect(back.entries.has("cover#1")).toBe(true);
  expect(back.entries.get("cover#1")!.far).toBeLessThan(0.01);
  expect(next(whole, at(10), 1, "now").entries.size).toBe(0);
});
