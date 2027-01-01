import { PREVIEW_MARK } from "@kinemate/schema";
import { expect, it } from "vitest";
import { topRoomIn } from "./top-room";

it("reads from the address how much of the file's top is covered", () => {
  expect(topRoomIn("#top=56")).toBe(56);
  expect(topRoomIn("#lang=en&top=12.4")).toBe(12);
});

it("keeps the cards where they are for anything else, and never sends them out of sight", () => {
  for (const hash of ["", "#", PREVIEW_MARK, "#top", "#top=", "#top=far", "#top=-40", "#top=NaN"]) expect(topRoomIn(hash)).toBe(0);
  for (const hash of ["#top=5000", "#top=Infinity"]) expect(topRoomIn(hash)).toBe(200);
});
