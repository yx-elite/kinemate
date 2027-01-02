import type { ConceptIdea, MakeNeed } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { NO_PLAN } from "../plan-change.ts";
import { together } from "../room.ts";
import { crankSlide, fourBar, lever, swingArm } from "./concept.test-data.ts";
import { airOf, atRest, blockedOn, changeIdea, checkNeeds, drivesOf, followed, frameOf, handlesOf, ideaSoFar, lookOverIdea, type Mechanism, measuredOf, mechanismOf, needFaults, NO_IDEA, planOf, playOf, pulled, strayed } from "./index.ts";
import { drawn, takenBy } from "./sketch.ts";
import { deepest, rangeOf, solidsOf } from "./solids.ts";

const made = (idea: ConceptIdea, sizes?: Record<string, number>): Mechanism => {
  const { mechanism, problems } = mechanismOf(idea, sizes);
  expect(problems).toEqual([]);
  return mechanism!;
};
const why = (idea: ConceptIdea, sizes?: Record<string, number>) => playOf(made(idea, sizes)).blocked.map(({ why }) => why);
const size = (idea: ConceptIdea, name: string, value: number) => ({ ...idea, sizes: idea.sizes.map((one) => (one.name === name ? { ...one, value } : one)) });

describe("the mechanisms that work", () => {
  it.each([swingArm, crankSlide, fourBar, lever])("go through their cycle with nothing in the way: %o", (idea) => {
    expect(why(idea())).toEqual([]);
  });
  it("pass the whole look of the programs", () => {
    for (const idea of [swingArm(), lever()]) expect(lookOverIdea(idea).faults).toEqual([]);
  });
});

describe("planted faults", () => {
  it("finds a crank that can't close its chain", () => {
    // A rod shorter than the crank: the two never meet the slide's line.
    expect(mechanismOf(size(crankSlide(), "rod", 30)).mechanism).toBeNull();
    // A four-bar whose crank can't go right round stops where the links are straight.
    const [stop] = why(size(fourBar(), "short", 130));
    expect(stop).toContain("Crank");
    expect(stop).toMatch(/\d/);
  });
  it("finds a stroke that doesn't reach", () => {
    // The arm must go 50 up, and its cylinder can 40.
    const idea = swingArm();
    const short = { ...idea, joints: idea.joints.map((joint) => (joint.id === "up" ? { ...joint, to: 40 } : joint)) };
    expect(why(short)[0]).toContain("40");
    // The cup hangs 10 mm over the plate.
    const high = { ...idea, bodies: idea.bodies.map((body) => (body.id === "arm" ? { ...body, grip: { at: ["arm", 0, "table_h + 12"] as [string, number, string], by: "suction" as const } } : body)) };
    expect(why(high)[0]).toMatch(/10 mm/);
  });
  it("finds what stands in the way, for a button and for the cycle", () => {
    // The arm lifts 10 mm only, and the second place has pins of 30.
    const low = made(swingArm(), { lift: 10 });
    const [hit] = playOf(low).blocked;
    expect(hit!.about).toEqual(expect.arrayContaining(["plate", "table_b"]));
    // A lever under a beam, with a button.
    const idea = lever();
    const beam = { ...idea, bodies: [...idea.bodies, { id: "beam", name: "Beam", kind: "frame" as const, boxes: [{ at: [250, 0, 320] as [number, number, number], size: [200, 60, 20] as [number, number, number] }] }] };
    const mechanism = made(beam);
    const blocked = blockedOn(mechanism, atRest(mechanism), "tip", 60)!;
    expect(blocked.why).toContain("Beam");
    expect(blocked.at).toBeGreaterThan(5);
    expect(blocked.at).toBeLessThan(40);
    expect(blockedOn(mechanism, atRest(mechanism), "tip", 5)).toBeNull();
  });
  it("finds a product set down beside its place, and a cycle that doesn't come home", () => {
    const idea = swingArm();
    const beside = { ...idea, bodies: idea.bodies.map((body) => (body.id === "table_b" ? { ...body, boxes: [{ at: [-400, 0, 0] as [number, number, number], size: [100, 100, "table_h"] as [number, number, string] }] } : body)) };
    expect(why(beside).join()).toContain("Table B");
    expect(lookOverIdea({ ...idea, cycle: idea.cycle.slice(0, -1) }).faults.map(({ about }) => about)).toContain("up");
  });
  it("says what is missing of half an idea, and draws what is there", () => {
    const { mechanism, faults } = lookOverIdea(NO_IDEA("empty"));
    expect(mechanism === null || mechanism.bodies.length === 0).toBe(true);
    expect(faults.map(({ about }) => about)).toEqual(expect.arrayContaining(["name", "bodies", "joints"]));
    // Written so far: the sizes, the points and two bodies, and a third that stands on a point nobody has said yet.
    const idea = swingArm();
    const half = ideaSoFar({ ...NO_IDEA("swing_arm"), sizes: idea.sizes, points: idea.points.slice(0, 5), bodies: [...idea.bodies.slice(0, 4), { ...idea.bodies[4]!, boxes: [{ at: "b", size: [10, 10, 10] }] }], joints: idea.joints });
    expect(half!.mechanism.bodies.map(({ id }) => id)).toEqual(["base", "column", "arm", "table_a"]);
    expect(half!.idea.joints).toHaveLength(2);
  });
});

describe("what the program works out", () => {
  it("is a cylinder twice as strong as its load needs, at 6 bar", () => {
    const mechanism = made(lever());
    const [drive] = drivesOf(mechanism, playOf(mechanism).at);
    // 10 kg at 300 mm, pushed at 100: 294 N to hold it at rest, and a little more to start.
    expect(drive!.need).toBeGreaterThan(294);
    expect(drive!.need).toBeLessThan(450);
    const force = (bore: number) => (Math.PI * bore ** 2 * 0.6 * 0.8) / 4;
    expect(force(drive!.cylinder!.bore!)).toBeGreaterThan(2 * drive!.need * 0.99);
    // Nearer to the pivot it needs more.
    const near = made(lever(), { near: 60 });
    expect(drivesOf(near, playOf(near).at)[0]!.need).toBeGreaterThan(drive!.need * 1.5);
  });

  const need = (measure: MakeNeed["measure"], value: number | string, is: MakeNeed["is"], id: string = measure ?? "words"): MakeNeed => ({ id, label: id, value, unit: "", from: "said", ...(measure && { measure }), ...(is && { is }) });
  it("is measured against what was asked, and nothing passes that nothing measures", () => {
    const mechanism = made(swingArm());
    const measured = measuredOf(mechanism, playOf(mechanism));
    expect(measured.lift).toBeCloseTo(50, 0);
    expect(measured.turn).toBeCloseTo(90, 0);
    expect(measured.load).toBe(1);
    expect(measured.carry).toBeCloseTo(250 * Math.SQRT2, 0);
    const found = checkNeeds([need("lift", 50, "least"), need("lift", 80, "least", "higher"), need("turn", 90, "exactly"), need("cycle_time", 2, "most"), need(undefined, "no water", undefined), need("load", "light", undefined, "wordy")], measured);
    expect(found.map(({ ok }) => ok)).toEqual([true, false, true, false, null, null]);
    expect(needFaults(found).map(({ about }) => about)).toEqual(["higher", "cycle_time"]);
  });

  it("goes along with a changed requirement: its product, its drive and the size behind it", () => {
    const after = (idea: ConceptIdea, was: MakeNeed, value: number) => {
      const next = made(followed(idea, [was], was, value));
      const play = playOf(next);
      return { ...measuredOf(next, play), drive: drivesOf(next, play.at)[0]!, ok: checkNeeds([{ ...was, value }], measuredOf(next, play))[0]!.ok };
    };
    const before = drivesOf(made(lever()), playOf(made(lever())).at)[0]!;
    const heavy = after(lever(), need("load", 10, undefined), 16);
    expect(heavy.load).toBe(16);
    expect(heavy.drive.need).toBeGreaterThan(before.need * 1.5);
    expect(heavy.drive.cylinder!.bore!).toBeGreaterThan(before.cylinder!.bore!);
    // The weight may be a size of the idea: then its slider goes along.
    const idea = { ...lever(), sizes: [...lever().sizes, { name: "mass", label: "Mass", value: 10, min: 5, max: 15, unit: "kg", why: "The words." }], bodies: lever().bodies.map((body) => (body.id === "load" ? { ...body, kg: "mass" } : body)) };
    expect(followed(idea, [], need("load", 10, undefined), 25).sizes.at(-1)).toMatchObject({ value: 25, max: 25 });
    expect(after(swingArm(), need("lift", 50, "least"), 70).ok).toBe(true);
    expect(after(swingArm(), need("carry", 250 * Math.SQRT2, "least"), 400).ok).toBe(true);
    expect(after(swingArm(), need("cycle_time", playOf(made(swingArm())).seconds, "most"), 3).cycle_time).toBeCloseTo(3, 1);
    // More than was asked may stay, and nothing goes along with the room it takes.
    expect(followed(swingArm(), [], need("lift", 30, "least"), 40)).toEqual(swingArm());
    expect(after(swingArm(), need("width", 900, "most"), 100).ok).toBe(false);
  });

  it("is a size from a pull on the sketch, within its limits", () => {
    const idea = swingArm();
    const mechanism = made(idea);
    const play = playOf(mechanism);
    const frames = frameOf(mechanism, play, { width: 900, height: 500 });
    const arm = handlesOf(idea, mechanism, frames, atRest(mechanism)).find(({ size }) => size === "arm")!;
    const { min, max } = idea.sizes[0]!;
    const longer = pulled(arm, 250, [arm.way[0] * 40, arm.way[1] * 40], { min, max });
    expect(longer).toBeCloseTo(290, -1);
    expect(pulled(arm, 250, [arm.way[0] * 9000, arm.way[1] * 9000], { min, max })).toBe(max);
  });
});

describe("round shapes", () => {
  const turned = (rounds: object[], lines?: unknown[]) => ({ ...swingArm(), bodies: swingArm().bodies.map((body) => (body.id === "base" ? { ...body, rounds, ...(lines && { lines }) } : body)) }) as ReturnType<typeof swingArm>;
  const corner = (k: number, n: number, r: number, wide = 1) => [r * wide * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n), 30];
  const figure = (n: number, wide = 1) => Array.from({ length: n + 1 }, (_, k) => corner(k, n, 60, wide));

  it("are true circles from above and boxes from the side", () => {
    const idea = { ...turned([{ at: [0, 0, 20], d: 120, h: 10 }]), views: ["front", "top"] } as ReturnType<typeof swingArm>;
    const mechanism = made(idea);
    const play = playOf(mechanism);
    const [front, top] = frameOf(mechanism, play, { width: 1000, height: 700 });
    const own = (frame: typeof front) => drawn(mechanism, frame!, atRest(mechanism), null).strokes.filter(({ body, kind }) => body === "base" && kind === "fixed").map(({ d }) => d);
    expect(own(top).filter((d) => d.includes("a"))).toHaveLength(1);
    expect(own(front).some((d) => d.match(/[ML]/g)!.length === 4)).toBe(true);
  });
  it("stand in each other's way as rounds, not as boxes", () => {
    const disc = solidsOf({ boxes: [], lines: [], rounds: [{ at: [0, 0, 0], axis: [0, 0, 1], r: 100, long: 10 }] });
    const block = (at: number) => solidsOf({ boxes: [{ from: [at, at, 0], to: [at + 20, at + 20, 10] }], lines: [], rounds: [] });
    expect(deepest(disc, block(75))).toBeLessThan(0);
    expect(deepest(disc, block(65))).toBeGreaterThan(5);
    expect(rangeOf(disc)).toEqual({ from: [-100, -100, 0], to: [100, 100, 10] });
  });
  it("are found in older ideas, where a circle was written as corners, and nothing else is", () => {
    const rounds = (lines: unknown[]) => made(turned([], lines)).bodies.find(({ id }) => id === "base")!.rounds;
    const whole = figure(12);
    expect(rounds([whole.slice(0, 7), whole.slice(6), [whole[0], whole[6]]])).toMatchObject([{ r: 60 }]);
    expect(made(turned([], [whole.slice(0, 7), whole.slice(6), [whole[0], whole[6]]])).bodies.find(({ id }) => id === "base")!.lines).toHaveLength(1);
    // A hexagon, a circle that isn't closed, and an oval stay as they are.
    for (const other of [[figure(6)], [whole.slice(0, 8)], [figure(12, 1.2).slice(0, 7), figure(12, 1.2).slice(6)]]) expect(rounds(other)).toEqual([]);
  });
});

describe("the room round a sketch", () => {
  // The free part of the stage at 1710 and at 1280 px, and a small card.
  for (const [width, height] of [[1040, 690], [645, 690], [250, 288]] as const)
    it(`keeps clear air on all four sides and stands in the middle, in ${width} x ${height} px`, () => {
      for (const idea of [swingArm(), lever()]) {
        const mechanism = made(idea);
        const play = playOf(mechanism);
        const plain = width === 250;
        const frames = frameOf(mechanism, play, { width, height, plain });
        const words = plain ? null : { degrees: String, mm: (value: number) => `${value} mm` };
        const box = [atRest(mechanism), ...[0.25, 0.5, 0.75].map((share) => play.at(play.seconds * share))].map((stand) => frames.map((frame) => takenBy(drawn(mechanism, frame, stand, words))).reduce(together)).reduce(together);
        const { side, top } = airOf({ width, height });
        expect(box.from[0]).toBeGreaterThan(side - 3);
        expect(width - box.to[0]).toBeGreaterThan(side - 3);
        // The names of the views stand over it.
        expect(box.from[1]).toBeGreaterThan(top - 3);
        expect(height - box.to[1]).toBeGreaterThan(top - 3);
        expect(Math.abs(box.from[0] - (width - box.to[0]))).toBeLessThan(6);
      }
    });
});

describe("on to the layout", () => {
  it("takes the sizes, joints and cycle along, with a lever's cylinder as the three joints it is", () => {
    const plan = planOf(lever(), NO_PLAN);
    expect(plan.sizes.map(({ name }) => name)).toEqual(["long", "near", "angle"]);
    expect(plan.joints.map(({ id, part }) => [id, part])).toEqual([["tip", "lever"], ["tip_barrel_turn", "tip_barrel"], ["tip_rod_way", "tip_rod"]]);
    expect(plan.joints[2]!.pin).toEqual({ port: "tip", to: "lever" });
    const steps = planOf(swingArm(), NO_PLAN).cycle;
    expect(steps).toHaveLength(8);
    expect(steps[1]).toMatchObject({ joint: "up", after: "step_1" });
  });
  it("finds a movement that became another one, and lets a size change it", () => {
    const idea = swingArm();
    const joints = made(idea).joints.map((joint) => ({ ...joint, moves: [] as string[] }));
    const sizes = { arm: 250, lift: 50, swing: 90, table_h: 180 };
    const now = (change: (joint: (typeof joints)[number]) => object, other = sizes) => strayed({ joints: joints.map((joint) => ({ ...joint, ...change(joint) })) as never, sizes: other }, idea).map(({ about }) => about);
    expect(now(() => ({}))).toEqual([]);
    expect(now(({ id }) => (id === "up" ? { to: 30 } : {}))).toEqual(["up"]);
    expect(now(({ id }) => (id === "up" ? { to: 30 } : {}), { ...sizes, lift: 30 })).toEqual([]);
    expect(now(({ id }) => (id === "round" ? { axis: [1, 0, 0] } : {}))).toEqual(["round"]);
    expect(now(({ id }) => (id === "round" ? { id: "other" } : {}))).toEqual(["round"]);
  });
  it("changes only what a change says", () => {
    const next = changeIdea(swingArm(), { id: "swing_arm", sizes: [{ ...swingArm().sizes[1]!, value: 60 }], remove: ["foot"] });
    expect(next.sizes.map(({ value }) => value)).toEqual([250, 60, 90, 180]);
    expect(next.points.map(({ name }) => name)).not.toContain("foot");
    expect(next.cycle).toEqual(swingArm().cycle);
  });
});
