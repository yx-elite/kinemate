import type { MotionFile, MotionStep } from "@kinemate/schema";
import type { DrawnFace, PreviewHandle } from "@kinemate/viewer";
import { useRef } from "react";
import { expect, it } from "vitest";
import { openPage } from "@/testing/open-page";
import { useMakeMove } from "./make-move-card";

const slide = { id: "stopper", name: "Stopper", parts: ["Line/Stopper"], evidence: "A cylinder", sure: "medium", kind: "slide", axis: [0, 0, 1], travel: 20, modelledAt: 0 } as const;
const machine = (groups: unknown[], steps: unknown[] = []) => ({ belts: [], stations: [], groups, steps }) as unknown as MotionFile;
const step = { id: "up", start: { first: true }, time: 1, by: "user", why: "", do: "move", group: "stopper", to: 20, profile: "smooth" } as unknown as MotionStep;
const face: DrawnFace = { normal: [1, 0, 0], middle: [5, 5, 5] } as unknown as DrawnFace;

let motion: MotionFile;
/** The card's hook on a page whose motion is `motion`. */
const opened = () =>
  openPage(() => {
    const view = useRef({ measure: () => [[0, 0, 0], [10, 10, 10]] } as unknown as PreviewHandle);
    return useMakeMove({ view, motion, change: () => true, up: "z", nameOf: (path) => path });
  });

it("closes for good once Undo takes away the move you edit", async () => {
  motion = machine([slide]);
  const page = await opened();
  await page.does(() => page.now.edit("stopper"));
  expect(page.now.draft?.name).toBe("Stopper");
  motion = machine([]);
  await page.draws();
  expect(page.now.draft).toBeUndefined();
  // Redo brings the move back, and a face picked for it since then opens nothing.
  motion = machine([slide]);
  await page.draws();
  await page.does(() => page.now.picked(face));
  expect(page.now.draft).toBeUndefined();
});

it("takes a move back to its own kind once a step leans on it, with the name and parts you gave it", async () => {
  motion = machine([slide]);
  const page = await opened();
  await page.does(() => page.now.edit("stopper"));
  await page.does(() => page.now.kind("belt"));
  await page.does(() => page.now.change({ ...page.now.draft!, name: "Gate" }));
  expect(page.now.draft?.kind).toBe("belt");
  motion = machine([slide], [step]);
  await page.draws();
  expect(page.now.draft).toMatchObject({ kind: "slide", name: "Gate", travel: 20 });
  expect(page.now.edited?.kindStays).toBe(true);
});

it("opens with no part, and takes the ones you click", async () => {
  motion = machine([]);
  const page = await opened();
  await page.does(() => page.now.start([]));
  expect(page.now.draft).toMatchObject({ name: "New motion", parts: [] });
  await page.does(() => page.now.toggle("Line/Lift"));
  expect(page.now.draft?.parts).toEqual(["Line/Lift"]);
});

it("starts with every part you selected, but the ones that already move", async () => {
  motion = machine([slide]);
  const page = await opened();
  await page.does(() => page.now.start(["Line/Lift", "Line/Stopper", "Line/Arm"]));
  expect(page.now.draft).toMatchObject({ name: "Line/Lift", parts: ["Line/Lift", "Line/Arm"] });
});
