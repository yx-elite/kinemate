import { filmHides, type FilmSet, type PlayedMotion, timing, type TourShot } from "@kinemate/schema";
import { expect, test, vi } from "vitest";
import type { ShotFrame } from "@/components/tour/tour-path";
import { camerasOf, createDresser, stillFilm, tourFilm, tourSeconds } from "./film-plan";

const motion = {
  belts: [],
  groups: [{ id: "lift", name: "Lift", parts: ["Line/Lift"], kind: "slide", axis: [0, 0, 1], travel: 40, modelledAt: 0 }],
  steps: [
    { id: "up", do: "move", group: "lift", to: 40, profile: "smooth", start: { first: true }, time: 1, glass: ["Line/Cover"] },
    { id: "down", do: "move", group: "lift", to: 0, profile: "smooth", start: { after: "up" }, time: 1 },
  ],
} as unknown as PlayedMotion;
const times = timing(motion.steps);
const set: FilmSet = { revision: "rev01", style: "shaded", tours: [{ id: "film" }], playback: { motion, name: "Lifter", placement: { up: "z", front: "-y" }, views: [{ id: "film", name: "Drive end" }] } as unknown as FilmSet["playback"] };
const hidingOf = (shot?: TourShot) => filmHides({ hides: ["Line/Fence"] }, shot);
const own: TourShot[] = [
  { id: "a", title: "All", from: [0, -1, 1], move: "orbit", seconds: 3.5, at: 0 },
  { id: "b", title: "Lift", from: [0, -1, 1], move: "push", seconds: 2, step: "up", at: -0.5, cycle: 3, transition: "cut" },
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
  const shotsAt = (speed: "slow" | "normal" | "fast", shots?: TourShot[]) => camerasOf({ ...set, tours: [{ id: "film", shots }] }, times, speed, true)[0]!.shots!;
  expect(shotsAt("slow", own).map(({ seconds }) => seconds)).toEqual([5.25, 3]);
  expect(shotsAt("normal", own)).toEqual(own);
  const [slow, normal, fast] = (["slow", "normal", "fast"] as const).map((speed) => shotsAt(speed));
  expect(normal.map(({ step }) => step)).toEqual([undefined, "up", undefined]);
  expect(tourSeconds(slow, times, true)).toBeGreaterThan(tourSeconds(normal, times, true));
  expect(tourSeconds(normal, times, true)).toBeGreaterThan(tourSeconds(fast, times, true));
});

test("every tour films its own shots, but one with none yet is no choice, and a view of a tour's id is a camera of its own", () => {
  const tours: FilmSet["tours"] = [{ id: "none", name: "Nothing yet", shots: [] }, { id: "film" }, { id: "clip", name: "Short clip", shots: own }];
  const named = (moves: boolean) => camerasOf({ ...set, tours }, times, "normal", moves).map(({ value, label, shots }) => [value, label, shots?.map(({ title }) => title)]);
  const films = [["tour:film", "Showcase tour", ["Lifter", "Lift", "One full cycle"]], ["tour:clip", "Short clip", ["All", "Lift"]]];
  expect(named(true)).toEqual([...films, ["start", "Start view", undefined], ["view:film", "Drive end", undefined]]);
  // Before a machine that stands still, only a camera that moves makes a film, so one is always there.
  expect(named(false)).toEqual(films);
  expect(camerasOf({ ...set, tours: [tours[0]!] }, times, "normal", false)).toMatchObject([{ made: true }]);
});

test("a tour opens on its first shot and plays every shot, and the cycle plays on through them", () => {
  const frames: ShotFrame[] = [0, 10].map((x) => () => ({ position: [x, -5, 3], target: [x, 0, 0] }) as ReturnType<ShotFrame>);
  const film = tourFilm({ hidingOf, framesOf: () => frames, glassOf: (shot) => (shot.id === "b" ? ["Line/Guard"] : null) }, motion, own, times, { skips: true })!;
  expect(film.seconds).toBeCloseTo(tourSeconds(own, times, true));
  expect(film.at(0).pose!.position[0]).toBeCloseTo(0);
  expect(film.at(0).glass.tour).toBeNull();
  const end = film.at(film.seconds - 0.01);
  expect(end.pose!.position[0]).toBeCloseTo(10);
  expect(end.glass.tour).toEqual(["Line/Guard"]);
  expect(film.at(0).playhead).toBe(0);
  // Two moments a tenth apart are a tenth apart in the cycle too.
  const [a, b] = [film.at(1).playhead, film.at(1.1).playhead];
  expect((b - a + times.cycle) % times.cycle).toBeCloseTo(0.1);
});

test("a tour leaves out what no shot shows: the cycle jumps there with the picture", () => {
  const film = tourFilm({ hidingOf, framesOf: (shots) => shots.map(() => () => ({ position: [0, -5, 3], target: [0, 0, 0] })), glassOf: () => null }, motion, [own[0]!, { ...own[1]!, cycle: 9 }], times, { skips: true })!;
  expect(film.seconds).toBe(5.5);
  expect(film.at(3.4).playhead).toBeCloseTo(1.4);
  expect(film.at(3.5).playhead).toBeCloseTo(1.5);
  expect(film.at(4).playhead).toBeCloseTo(0);
});

test("with nothing left out, the whole cycles play and the shot before holds", () => {
  const frames: ShotFrame[] = [0, 10].map((x) => (u) => ({ position: [x + u, -5, 3], target: [x, 0, 0] }) as ReturnType<ShotFrame>);
  const late = [own[0]!, { ...own[1]!, cycle: 9 }];
  const film = tourFilm({ hidingOf, framesOf: () => frames, glassOf: () => null }, motion, late, times, { skips: false })!;
  expect(film.seconds).toBe(tourSeconds(late, times, false));
  expect(film.seconds % times.cycle).toBeCloseTo(0);
  expect(film.at(9.5)).toMatchObject({ playhead: 9.5 % times.cycle, pose: { position: [1, -5, 3] } });
});

test("a tour of a machine that doesn't show yet is no film", () => {
  expect(tourFilm({ hidingOf, framesOf: () => null, glassOf: () => null }, motion, own, times, { skips: true })).toBeNull();
});

test("parts turn to glass and hide only when that changes, as each telling starts a fade", () => {
  const setGlass = vi.fn();
  const setFilmHiding = vi.fn();
  const dress = createDresser({ setGlass, setFilmHiding });
  const hiding = hidingOf();
  dress({ glass: { step: ["a"], tour: null }, hiding });
  dress({ glass: { step: ["a"], tour: null }, hiding });
  dress({ glass: { step: null, tour: null }, hiding });
  expect(setFilmHiding.mock.calls).toEqual([[hiding]]);
  expect(setGlass.mock.calls).toEqual([
    [["a"], "step"],
    // Glass from before the first telling goes.
    [null, "tour"],
    [null, "step"],
  ]);
});
