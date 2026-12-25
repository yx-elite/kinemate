import type { TourShot } from "@kinemate/schema";
import { expect, it } from "vitest";
import { openPage } from "@/testing/open-page";
import { useLooked, useSettled } from "./use-settled";

const shotsOf = (...ids: string[]): TourShot[] => ids.map((id) => ({ id, title: id, from: [0, -1, 1], move: "hold", seconds: 3 }));

it("gives each shot as soon as the 3D view looked along it, and starts anew with another tour", async () => {
  let made = shotsOf("whole", "infeed");
  const settle = function* (shots: readonly TourShot[]) {
    const clear = shots.map((shot) => ({ ...shot, title: `${shot.title}, clear` }));
    yield* clear;
    return clear;
  };
  /** The steps the page takes, each when it is told to. */
  const steps: (() => void)[] = [];
  const soon = (run: () => void) => (steps.push(run), () => undefined);
  const page = await openPage(() => {
    const tour = useSettled(made, settle, true, { soon });
    return { done: tour.done, titles: [useLooked(tour.looked, "whole")?.title, useLooked(tour.looked, "infeed")?.title] };
  });
  const step = () => page.does(() => steps.shift()!());

  expect(page.now).toEqual({ done: false, titles: [undefined, undefined] });
  await step();
  expect(page.now.titles).toEqual(["whole, clear", undefined]);
  await step();
  expect(page.now).toEqual({ done: false, titles: ["whole, clear", "infeed, clear"] });
  await step();
  expect(page.now.done).toBe(true);

  made = shotsOf("infeed");
  await page.draws();
  await step();
  expect(page.now).toEqual({ done: false, titles: [undefined, "infeed, clear"] });
});
