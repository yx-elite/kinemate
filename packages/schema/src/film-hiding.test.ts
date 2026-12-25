import { expect, it } from "vitest";
import { filmHides, hiddenBy } from "./film-hiding.ts";

const [guard, gate, handle, post, cabinet] = ["Cell/Guard:1", "Cell/Guard:1/Gate:1", "Cell/Guard:1/Gate:1/Handle:1", "Cell/Guard:1/Post:1", "Cell/Cabinet:1"];
const all = [guard, gate, handle, post, cabinet];

/** Which of the machine's parts a film leaves out. */
const hidden = (...film: Parameters<typeof filmHides>) => all.filter(hiddenBy(filmHides(...film)));

it("hides what the whole tour hides in every shot, and what one shot hides only there", () => {
  const tour = { hides: [cabinet] };
  expect(hidden(tour)).toEqual([cabinet]);
  expect(hidden(tour, { hides: [post] })).toEqual([post, cabinet]);
  expect(hidden({}, undefined)).toEqual([]);
});

it("lets a shot show a part again out of a hidden sub-assembly, and the nearest word to a part counts, however deep", () => {
  const tour = { hides: [guard] };
  expect(hidden(tour)).toEqual([guard, gate, handle, post]);
  expect(hidden(tour, { shows: [gate] })).toEqual([guard, post]);
  // The shot shows the gate, but not its handle.
  expect(hidden(tour, { shows: [gate], hides: [handle] })).toEqual([guard, handle, post]);
  // A shot that shows the whole guard takes no notice of a part of it that the tour hides by itself.
  expect(hidden({ hides: [post] }, { shows: [guard] })).toEqual([]);
});

it("takes no part for another whose path only starts the same, and a part that is gone hides nothing", () => {
  expect(["Cell/Guard:10", "Cell/Guard:1/Gate:10"].filter(hiddenBy(filmHides({ hides: [guard] }, { shows: [gate] })))).toEqual(["Cell/Guard:1/Gate:10"]);
  expect(hidden({ hides: ["Cell/Gone:1"] }, { shows: ["Cell/Gone:1/Door:1"] })).toEqual([]);
});

it("hides the fasteners as a group: no shot brings one of them back", () => {
  expect(hidden({ hides: [guard] }, { shows: [gate, handle] }, [handle])).toEqual([guard, handle, post]);
});
