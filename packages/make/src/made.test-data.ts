import type { PlanPart } from "@kinemate/schema";

/** A plain block of a part for tests, its middle over the port it stands on. */
export const made = (id: string, [w, d, h]: [number, number, number], on: string, more: Partial<PlanPart> = {}): PlanPart => ({
  id,
  name: id,
  kind: "made",
  does: "Is there.",
  material: "EN AW-6082 T6",
  colour: "aluminium",
  blocks: [{ shape: "box", from: [-w / 2, -d / 2, 0], to: [w / 2, d / 2, h] }],
  ports: [
    { name: "under", at: [0, 0, 0], out: "-z" },
    { name: "top", at: [0, 0, h], out: "+z" },
    { name: "right", at: [w / 2, 0, h / 2], out: "+x" },
  ],
  places: [{ port: "under", on }],
  ...more,
});
