import { expect, it } from "vitest";
import { createDraftStore } from "./prompt-bar";

it("puts words the page writes, such as the question for a tour, after the ones you typed", () => {
  const draft = createDraftStore();
  draft.add("Make a tour.");
  expect(draft.get()).toBe("Make a tour.");
  draft.set("The lift is slow. ");
  draft.add("Make a tour.");
  // A second click adds nothing.
  draft.add("Make a tour.");
  expect(draft.get()).toBe("The lift is slow.\nMake a tour.");
});
