import { type FilmSet, type PlayedMotion, timing, type TourShot } from "@kinemate/schema";
import { expect, test, vi } from "vitest";
import type { ShotFrame } from "@/components/tour/tour-path";
import { createGlazier, shotsOf, stillFilm, tourFilm, tourSeconds } from "./film-plan";

const motion = {
  belts: [],
  groups: [{ id: "lift", name: "Lift", parts: ["Line/Lift"], kind: "slide", axis: [0, 0, 1], travel: 40, modelledAt: 0 }],
  steps: [
    { id: "up", do: "move", group: "lift", to: 40, profile: "smooth", start: { first: true }, time: 1, glass: ["Line/Cover"] },
    { id: "down", do: "move", group: "lift", to: 0, profile: "smooth", start: { after: "up" }, time: 1 },
  ],
} as unknown as PlayedMotion;
const times = timing(motion.steps);
const set = (shots?: TourShot[]): FilmSet => ({ revision: "rev01", shots, playback: { motion, name: "Lifter", placement: { up: "z", front: "-y" } } as FilmSet["playback"] });
const own: TourShot[] = [
  { id: "a", title: "All", words: "", from: [0, -1, 1], move: "orbit", seconds: 4 },
  { id: "b", title: "Lift", words: "", from: [0, -1, 1], move: "push", seconds: 2, step: "up", transition: "cut" },
];

test("a camera that stands still films whole cycles, and leaves the camera to you", () => {
  const film = stillFilm(motion, times, 3);
  expect(film.seconds).toBe(6);
  expect(film.at(2.5)).toMatchObject({ playhead: 0.5, pose: null, dark: 0 });
  // The step that runs looks through its cover, and the next one doesn't.
  expect(film.at(0.5).glass.step).toEqual(["Line/Cover"]);
  expect(film.at(1.5).glass.step).toBeNull();
});

test("the speed changes how long the shots are, of your own tour and of the one Kinemate makes", () => {
  expect(shotsOf(set(own), times, "slow").map(({ seconds }) => seconds)).toEqual([6, 3]);
  const [slow, normal, fast] = (["slow", "normal", "fast"] as const).map((speed) => shotsOf(set(), times, speed));
  expect(normal.map(({ step }) => step)).toEqual([undefined, "up", undefined]);
  expect(tourSeconds(slow, times)).toBeGreaterThan(tourSeconds(normal, times));
  expect(tourSeconds(normal, times)).toBeGreaterThan(tourSeconds(fast, times));
});

test("a tour opens on its first shot, plays every shot, and never starts the cycle again on its own", () => {
  const frames: ShotFrame[] = [0, 10].map((x) => () => ({ position: [x, -5, 3], target: [x, 0, 0] }) as ReturnType<ShotFrame>);
  const film = tourFilm({ framesOf: () => frames, glassOf: (shot) => (shot.id === "b" ? ["Line/Guard"] : null) }, motion, own, times)!;
  expect(film.seconds).toBeCloseTo(tourSeconds(own, times));
  expect(film.at(0).pose!.position[0]).toBeCloseTo(0);
  expect(film.at(0).glass.tour).toBeNull();
  const end = film.at(film.seconds - 0.01);
  expect(end.pose!.position[0]).toBeCloseTo(10);
  expect(end.glass.tour).toEqual(["Line/Guard"]);
  // Two moments a tenth apart are a tenth apart in the cycle too.
  const [a, b] = [film.at(1).playhead, film.at(1.1).playhead];
  expect((b - a + times.cycle) % times.cycle).toBeCloseTo(0.1);
});

test("a tour of a machine that doesn't show yet is no film", () => {
  expect(tourFilm({ framesOf: () => null, glassOf: () => null }, motion, own, times)).toBeNull();
});

test("parts turn to glass only when that changes, as each telling starts a fade", () => {
  const setGlass = vi.fn();
  const glaze = createGlazier({ setGlass });
  glaze({ glass: { step: ["a"], tour: null } });
  glaze({ glass: { step: ["a"], tour: null } });
  glaze({ glass: { step: null, tour: null } });
  expect(setGlass.mock.calls).toEqual([
    [["a"], "step"],
    // Glass from before the first telling goes.
    [null, "tour"],
    [null, "step"],
  ]);
});
