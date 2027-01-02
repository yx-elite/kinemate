import { describe, expect, it } from "vitest";
import { placed, smallPlan } from "./plan.test-data.ts";
import { workOutSums } from "./sums.ts";

const sumsOf = (change: Parameters<typeof smallPlan>[0]) => {
  const plan = smallPlan(change);
  return workOutSums(plan, placed(plan));
};

describe("workOutSums", () => {
  const bend = { part: "cover", name: "Cover", held: "one end" as const, length: 200, force: 100, section: { d: 20 }, e: 210_000, yield: 300, atMost: 0.5 };

  it("bends a round bar as the book does", () => {
    const { sums, problems } = sumsOf((plan) => plan.bends.push(bend));
    // f = F L³ / 3 E I with I = π 20⁴ / 64 = 7854 mm⁴, and σ = F L / W with W = 785.4 mm³.
    expect(sums.find(({ id }) => id === "bend_0")!.value).toBeCloseTo(0.1617, 3);
    expect(sums.find(({ id }) => id === "stress_0")!.value).toBeCloseTo(25.46, 1);
    expect(problems).toEqual([]);
  });

  it("tells a bar that bends too far", () => {
    expect(sumsOf((plan) => plan.bends.push({ ...bend, atMost: 0.1 })).problems).toMatchObject([{ about: "cover", text: expect.stringMatching(/at most 0\.1/) }]);
  });

  it("adds a chain of sizes up at its worst", () => {
    const links = [
      { name: "Bore", size: 40, way: "+" as const, zone: "H7" },
      { name: "Shaft", size: 40, way: "-" as const, zone: "g6" },
    ];
    const { sums } = sumsOf((plan) => plan.chains.push({ name: "Play", why: "It slides", links, atLeast: 0.005, atMost: 0.06 }));
    expect(sums.filter(({ id }) => id.startsWith("chain_0")).map(({ value, ok }) => [value, ok])).toEqual([[0.009, true], [0.05, true]]);
    const tight = sumsOf((plan) => plan.chains.push({ name: "Play", why: "It slides", links, atLeast: 0.02, atMost: 0.06 }));
    expect(tight.problems).toHaveLength(1);
  });
});
