import { expect, it } from "vitest";
import { angleText } from "./angle.ts";
import { soundsSmall } from "./small.ts";

it("says turns from more than one full turn on", () => {
  expect([90, 360, 540, 12_960, -720].map(angleText)).toEqual(["90°", "360°", "1.5 turns", "36 turns", "2 turns"]);
});

it("finds the made parts that only sound like a fastener", () => {
  const part = (name: string, item?: string) => ({ name, stock: item ? { item } : undefined }) as never;
  expect(soundsSmall([part("Spindle End Washer"), part("Washer M6", "washer"), part("Crank Arm"), part("Nutcracker")])).toEqual(["Spindle End Washer"]);
});
