import { expect, it } from "vitest";
import { smallPlan } from "./plan.test-data.ts";
import { portWords } from "./port-words.ts";
import { stockKinds } from "./stock.ts";

it("says where the holes of a part of the list are before it is in the plan", () => {
  const words = portWords(null, { stock: [{ item: "rotary_drive_body", with: { torque: 15 } }] });
  expect(words).toMatch(/base_holes: at \(0, 0, 0\), out \(0, 0, -1\); 4 holes M\d+, \d+ deep; spots (\([-\d., ]+\) ?){4}/);
  expect(portWords(null, { stock: [{ item: "rotary_drive_body", with: { torque: 7 } }] })).toContain("torque");
});

it("says where the ports of a part of the plan are in the machine", () => {
  const words = portWords(smallPlan(), { parts: ["cover", "nothing"] });
  expect(words).toContain("holes: at (0, 0, 10), out (0, 0, 1); 2 holes d 6.6 right through; spots (-25, 0, 10) (25, 0, 10)");
  expect(words).toContain("holes: at (0, 0, 30), out (0, 0, 1); spots (-25, 0, 30) (25, 0, 30)");
  expect(words).toContain("nothing: there is no such part in the plan");
});

it("says what a kind comes in before anything is chosen, both of its parts, and each once", () => {
  const words = portWords(null, { stock: [{ item: "cylinder_body" }, { item: "cylinder_rod", with: {} }, { item: "shaft" }] });
  expect(words.match(/^cylinder_rod: /gm)).toHaveLength(1);
  expect(words).toContain("with: bore (32, 40, 50, 63), stroke");
  expect(words).toContain("ports: bottom (-z), top (+z)");
  expect(portWords(null, { stock: [{ item: "gripper" }] })).toContain("is not on the list");
  const kinds = stockKinds(() => true);
  expect(kinds).toContain("cylinder_body + cylinder_rod: Air cylinder ISO 15552\n");
  expect(kinds).not.toContain("ports");
});

it("finds a profile by what it has to do, and says so when a kind can't be found that way", () => {
  const words = portWords(null, { stock: [{ item: "profile", need: { size: "40x40", load: 400, span: 800 } }, { item: "shaft", need: { load: 10 } }] });
  expect(words).toMatch(/those that fit best first:\n {2}entry "pba\.ps4040l-8": .*; holds: .*\n {2}entry "pba\.ps4040-8": /);
  expect(words).toContain("shaft: `need` is for profiles and tubes only");
});
