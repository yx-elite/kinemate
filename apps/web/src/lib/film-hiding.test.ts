import type { Timing } from "@kinemate/schema";
import { expect, it } from "vitest";
import { editTour } from "@/server/tour-line";
import { hidesAfter } from "./film-hiding";

const [guard, door, post, cabinet] = ["/m/Guard:1", "/m/Guard:1/Door:1", "/m/Guard:1/Post:1", "/m/Cabinet:1"];

it("takes a change of Kinora's back, and leaves what you hid or showed since", () => {
  const changes = [{ before: null, after: [guard, cabinet] }];
  expect(hidesAfter([guard, cabinet], changes, true)).toBeUndefined();
  // You hid the post by yourself before, and showed the cabinet since.
  expect(hidesAfter([guard, post], changes, true)).toEqual([post]);
  // Taking a change back that showed two parts hides them again, under what you hid since too.
  expect(hidesAfter([cabinet], [{ before: [door, post], after: null }], true)).toEqual([cabinet, door, post]);
  expect(hidesAfter([guard], [{ before: [door, post], after: null }], true)).toEqual([guard]);
  // Showing one part more brings back none that an earlier change hid and you showed.
  expect(hidesAfter([guard], [{ before: [guard, cabinet], after: [guard, cabinet, post] }])).toEqual([guard]);
});

it("shows one part of a hidden sub-assembly for Kinora, but not while the part list can't be read", () => {
  const tour = { id: "main", shots: [], made: true, hides: [guard], timing: {} as Timing };
  const edit = { hiding: { show: [door] } };
  expect(editTour(tour, edit, [door, post, cabinet])).toEqual({ lists: { hides: [post], shots: undefined }, changed: [], hides: { before: [guard], after: [post], shown: [door] } });
  expect(() => editTour(tour, edit, undefined)).toThrow("The part list can't be read now");
  // The whole of it needs no list.
  expect(editTour(tour, { hiding: { show: [guard] } }, undefined).lists.hides).toBeUndefined();
});
