import type { MakePlan, PlanPart } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { NO_PLAN } from "./plan-change.ts";
import { resolvePlan } from "./resolve.ts";
import { swapped } from "./swap.ts";

const bought = (id: string, item: string, chosen: Record<string, string | number>, places: PlanPart["places"]): PlanPart => ({ id, name: id, kind: "bought", does: "Is there.", colour: "aluminium", stock: { item, with: chosen }, places });
const plan: MakePlan = {
  ...NO_PLAN,
  parts: [
    bought("post", "profile", { size: "40x40", length: 400 }, [{ port: "start", on: "ground" }]),
    bought("beam", "profile", { size: "40x40", length: 300 }, [{ port: "start", on: "post.right" }]),
    bought("lift", "cylinder_body", { bore: 32, stroke: 100 }, [{ port: "rear", on: "ground", shift: [300, 0] }]),
  ],
  screws: [{ id: "corner", bracket: "gusset", through: "beam", into: "post" }],
};
const first = resolvePlan(plan);

describe("another one of its family", () => {
  it("takes the place of a profile that is as big, and keeps its corners", () => {
    const next = resolvePlan(swapped(plan, "beam", { type: "light" }));
    expect(next.problems).toEqual(first.problems);
    expect(next.machine!.parts.find(({ id }) => id === "beam")!.stock!.sizes.code).toContain("4040L");
    expect(next.machine!.fastened[0]!.text).toBe(first.machine!.fastened[0]!.text);
  });

  it("is refused when it is bigger or smaller, and says why", () => {
    expect(() => swapped(plan, "beam", { size: "40x80" })).toThrow(/is 40 x 80 x 300 mm and not 40 x 40 x 300 mm. Another outside size changes the layout/);
    expect(() => swapped(plan, "post", { size: "30x30" })).toThrow("outside size");
    expect(() => swapped(plan, "lift", { bore: 40 })).toThrow("ask for it in the chat");
    expect(() => swapped(plan, "lift", { stroke: 125 })).toThrow("ask for it in the chat");
  });

  it("is refused when there is no such one", () => {
    expect(() => swapped(plan, "beam", { type: "extra" })).toThrow();
  });
});
