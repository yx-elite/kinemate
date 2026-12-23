import { describe, expect, it } from "vitest";
import { busiest } from "./busiest";

const step = (id: string, start: object, time: number) => ({ id, start, time }) as Parameters<typeof busiest>[0][number];

describe("busiest", () => {
  it("starts where the most steps run at once", () => {
    expect(busiest([step("a", { first: true }, 30), step("b", { after: "a" }, 10), step("c", { with: "b" }, 10), step("d", { after: "b" }, 20)])).toBe(30);
  });
  it("starts at the beginning of a cycle with nothing livelier later, or with no steps", () => {
    expect(busiest([step("a", { first: true }, 60)])).toBe(0);
    expect(busiest([])).toBe(0);
  });
});
