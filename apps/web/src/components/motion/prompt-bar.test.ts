import { afterEach, expect, it, vi } from "vitest";
import { openPage } from "@/testing/open-page";
import { createDraftStore, useMessage } from "./prompt-bar";
import type { Chosen } from "./refs";

afterEach(() => vi.unstubAllGlobals());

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

it("forgets a shot you pointed at once another tour opens, and the steps too once another cycle does, and keeps your words and the parts", async () => {
  let [tour, cycle] = ["showcase", "c1"];
  const page = await openPage(() => useMessage(tour, cycle));
  const [step, shot, part]: Chosen[] = [{ id: "down", words: "Lift" }, { shot: "start", words: "Shot 1" }, { path: "Cell/Lift:1", words: "Lift", n: 1 }];
  const choose = async () => {
    await page.does(() => page.now.setChips([step, shot, part]));
    await page.draws();
    expect(page.now.chips).toEqual([step, shot, part]);
  };
  await page.does(() => page.now.draft.set("Slower, please."));
  await choose();

  tour = "for-the-customer";
  await page.draws();
  expect(page.now.chips).toEqual([step, part]);

  await choose();
  cycle = "c2";
  await page.draws();
  expect(page.now.chips).toEqual([part]);
  expect(page.now.draft.get()).toBe("Slower, please.");
});
