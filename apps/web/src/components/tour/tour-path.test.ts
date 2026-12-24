import { blocksOf, type DrawnBox, filmOf, mergeProposal, onLine, type ShotCamera, type ShotWalk, timing, TOUR_FADE, TOUR_GLIDE, type TourShot } from "@kinemate/schema";
import { type CameraPose, dollyPose, type PreviewHandle, shotPose } from "@kinemate/viewer";
import { describe, expect, it } from "vitest";
import { followOf } from "@/lib/tour-follow";
import { alongWith, cameraFrame, clearShot, glassAt, momentOf, openingPass, type Pass, passAgain, passFrom, type ShotFrame, shotFrames, shotViews, walkFrame, withCuts } from "./tour-path";

const steps = [
  { id: "up", start: { first: true as const }, time: 2 },
  { id: "down", start: { after: "up" }, time: 2 },
];
const cycle = timing(steps);
/** The whole machine from the start of the 4 s cycle, then the lift half a second before the step "down" starts at 2 s of the next one. */
const shots: TourShot[] = [
  { id: "a", title: "Whole", from: [1, -1, 1], move: "orbit", seconds: 4, at: 0 },
  { id: "b", title: "Lift", from: [-1, -1, 1], move: "push", step: "down", seconds: 3, at: -0.5, cycle: 2 },
];
const film = filmOf(shots, cycle);
const bases: CameraPose[] = [
  { position: [4, -4, 4], target: [0, 0, 0] },
  { position: [-2, -2, 2], target: [0, 0, 1] },
];
const hold: CameraPose = { position: [10, 0, 0], target: [0, 0, 0] };
const sky = [0, 0, 1];
const frames: ShotFrame[] = [(u) => shotPose(bases[0]!, "orbit", u, sky), (u) => shotPose(bases[1]!, "push", u, sky)];
const at = (pass: Pass, t: number, still = false) => momentOf(pass, t, frames, cycle, still);

/** The tour `withCuts` gives, once it looked at every glide. */
function cutsOf(...given: Parameters<typeof withCuts>) {
  const work = withCuts(...given);
  for (let next = work.next(); ; next = work.next()) if (next.done) return next.value;
}

describe("the frame of a shot", () => {
  const stage = { shotOf: () => bases[0]! } as unknown as PreviewHandle;
  const framed = (shot: Partial<TourShot>) => shotFrames(stage, [{ ...shots[0]!, ...shot }], cycle, () => [], sky)![0]!;
  const view = { position: [4000, 0, 1000], target: [0, 0, 1000] } as ShotCamera["start"];

  it("stands still with a move that holds", () => {
    expect(framed({ move: "hold" })(0, 0)).toEqual(framed({ move: "hold" })(1, 3));
    expect(framed({ move: "hold", camera: { start: view, end: view } })(0.3, 0)).toEqual({ position: [4, 0, 1], target: [0, 0, 1] });
  });

  it("moves through its own view, which it shows halfway, when it starts and ends there", () => {
    const frame = framed({ move: "orbit", camera: { start: view, end: view } });
    const [start, middle] = [frame(0, 0), frame(0.5, 0)];
    expect(start.position).not.toEqual(middle.position);
    middle.position.forEach((at, axis) => expect(at).toBeCloseTo([4, 0, 1][axis]!));
  });

  it("goes from its start to its end, whatever its move, when they differ", () => {
    const end = { ...view, position: [2000, 0, 1000] } as ShotCamera["end"];
    const frame = framed({ move: "orbit", camera: { start: view, end } });
    expect(frame(0, 0).position).toEqual([4, 0, 1]);
    expect(frame(1, 0).position).toEqual([2, 0, 1]);
  });
});

describe("the frame of a shot that walks", () => {
  const walk = { points: [{ at: [0, -8000, 0], looks: "robot" }, { at: [0, -4000, 0] }], eye: 1600 } as ShotWalk;
  /** A robot that drives along X, a metre a second. */
  const follow = (id: string, seconds: number) => (id === "robot" ? [seconds, 0, 1.6] : null);
  const close = (one: readonly number[], other: readonly number[]) => one.forEach((at, axis) => expect(at).toBeCloseTo(other[axis]!, 3));
  /** The frame of a walk of a machine whose floor lies at `height` metres in its own frame. */
  const framed = (height = 0) => {
    const stage = { floorUnder: ([x, y]: readonly number[]) => [x!, y!, height] } as unknown as PreviewHandle;
    return (camera: ShotWalk) => shotFrames(stage, [{ ...shots[0]!, camera }], cycle, () => [], sky, follow)![0]!;
  };

  it("walks on the floor as the machine stands on it now, also when it stood lower as you made the walk", () => {
    close(framed(-0.8)(walk)(0, 0).position, [0, -8, 0.8]);
  });

  it("goes from its first point to its last at its eye height, whatever the shot's move, and turns to what each point looks at", () => {
    const frame = framed()(walk);
    close(frame(0, 0).position, [0, -8, 1.6]);
    close(frame(0, 0).target, [0, 0, 1.6]);
    // It looks where the robot stands by then.
    close(frame(0, 3).target, [3, 0, 1.6]);
    const end = frame(1, 3);
    close(end.position, [0, -4, 1.6]);
    // Straight ahead from there.
    expect(end.target[0]).toBeCloseTo(0, 3);
    expect(end.target[1]).toBeGreaterThan(-4);
  });

  it("looks straight ahead for a thing that is gone", () => {
    const { position, target } = walkFrame({ ...walk, points: walk.points.map(({ at }) => ({ at, looks: "gone" })) }, sky, follow)(0, 0);
    expect(target[0]).toBeCloseTo(0, 6);
    expect(target[2]).toBeCloseTo(position[2], 6);
  });
});

describe("the cuts of a tour", () => {
  it("cuts where the glide flies past a part, and looks along the whole way there with the cycle halfway", () => {
    const looked: [readonly CameraPose[], number][] = [];
    const cut = cutsOf(shots, frames, cycle, (way, seconds) => looked.push([way, seconds]) > 0);
    // The shot before stays on for the time the glide took, so the cycle never jumps for the cut.
    expect(cut).toEqual([{ ...shots[0], seconds: 5.5 }, { ...shots[1], transition: "cut" }]);
    const [[way, seconds]] = looked as [(typeof looked)[0]];
    expect(looked).toHaveLength(1);
    expect(way[0]!.position[0]).toBeCloseTo(shotPose(bases[0]!, "orbit", 1, sky).position[0]);
    expect(way.at(-1)!.position[0]).toBeCloseTo(shotPose(bases[1]!, "push", 0, sky).position[0]);
    // The camera gets there half a second before the step "down" starts at 2 s.
    expect(seconds).toBeCloseTo(1.5 - TOUR_GLIDE / 2);
  });

  it("never moves a shot for a cut, so each glide is looked at with the cycle where it stands, whatever was cut before it", () => {
    const looked: number[] = [];
    const three = onLine([shots[0]!, { ...shots[1]!, step: undefined, at: undefined, cycle: undefined }, { ...shots[0]!, id: "c", at: undefined }], cycle);
    const cut = cutsOf(three, [...frames, frames[0]!], cycle, (_, seconds) => looked.push(seconds) > 0);
    // The glides end at 5.5 s and 10 s, in the second and third loops of 4 s.
    expect(looked).toEqual([5.5 - TOUR_GLIDE / 2 - 4, 10 - TOUR_GLIDE / 2 - 8]);
    expect(blocksOf(cut, cycle).map(({ from }) => from)).toEqual(blocksOf(three, cycle).map(({ from }) => from));
    expect(filmOf(cut, cycle).length).toBe(filmOf(three, cycle).length);
  });

  it("leaves a free glide and a fade as they are", () => {
    expect(cutsOf(shots, frames, cycle, () => false)).toEqual(shots);
    const fading = shots.map((shot) => ({ ...shot, transition: "fade" as const }));
    expect(cutsOf(fading, frames, cycle, () => true)).toEqual(fading);
  });

  it("looks at a glide over a part with no shot too, as a video may play it, and moves nothing for it", () => {
    const apart = [shots[0]!, { ...shots[1]!, cycle: 5 }];
    expect(cutsOf(apart, frames, cycle, () => true)).toEqual([apart[0], { ...apart[1], transition: "cut" }]);
  });
});

describe("a shot from a side with a clear view", () => {
  const lift = shots[1]!;
  const sides: TourShot["from"][] = [lift.from, [1, -1, 1], [0, -1, 1]];
  const shown = { paths: ["Lift"], time: { start: 2, end: 4 }, moving: ["Lift", "Pallet"], sky };
  /** A 3D view that frames each side but those in `unseen`, and says the way `way` is clearest, through `glass`. */
  function stage({ way = 0, glass = [] as string[], unseen = [] as number[] }) {
    const asked: unknown[][] = [];
    return {
      asked,
      shotsOf: (_: readonly string[], from: readonly unknown[]) => from.map((__, at) => (unseen.includes(at) ? null : { position: [at, -5, 1], target: [0, 0, 1] }) as CameraPose | null),
      clearWay: (...what: unknown[]) => (asked.push(what), { way, glass }),
    };
  }

  it("looks along the whole of the shot's move from each side, with its step halfway", () => {
    const view = stage({});
    expect(clearShot(view, lift, sides, shown)).toEqual(lift);
    const [ways, at, looked, moving] = view.asked[0] as [CameraPose[][], number, unknown, unknown];
    expect(ways.map((poses) => poses.length)).toEqual([3, 3, 3]);
    expect(ways[0]![2]).toEqual(shotPose({ position: [0, -5, 1], target: [0, 0, 1] }, "push", 1, sky));
    expect([at, looked, moving]).toEqual([3, { paths: ["Lift"], open: false }, ["Lift", "Pallet"]]);
  });

  it("goes to the clearest side, and looks through what still stands in front there", () => {
    expect(clearShot(stage({ way: 1, glass: ["Fence"] }), lift, sides, shown)).toEqual({ ...lift, from: [1, -1, 1], seeThrough: ["Fence"] });
    // The first side frames nothing, so the second way is the third side.
    expect(clearShot(stage({ way: 1, unseen: [0] }), lift, sides, shown).from).toEqual([0, -1, 1]);
  });

  it("keeps a belt's own frame solid, and the shot as it is while nothing shows", () => {
    const view = stage({});
    clearShot(view, { ...lift, move: "slide" }, sides, shown);
    expect(view.asked[0]![2]).toEqual({ paths: ["Lift"], open: true });
    expect(clearShot(stage({ unseen: [0, 1, 2] }), lift, sides, shown)).toEqual(lift);
  });
});

describe("a pass of the tour", () => {
  it("plays the shots from the one it starts at, after a still one that holds the camera where it stood", () => {
    const pass = passFrom(film, 1, hold, cycle);
    expect(pass.shots.map(({ start, arrive, end }) => [start, arrive, end])).toEqual([[0, 0, 0], [0, TOUR_GLIDE, TOUR_GLIDE + 3]]);
    expect(at(pass, 0)).toMatchObject({ pose: hold, shot: 1, through: 0 });
  });

  it("sets the cycle where the camera gets to the shot as it stands on the line", () => {
    // The step "down" starts at 2 s; the camera gets there 0.5 s before.
    expect(at(passFrom(film, 1, hold, cycle), TOUR_GLIDE).playhead).toBeCloseTo(1.5);
  });

  it("has the machine wait at the start of the cycle while the camera comes from where it stood", () => {
    const pass = passFrom(film, 0, hold, cycle);
    expect([0, 1, TOUR_GLIDE, TOUR_GLIDE + 1].map((t) => at(pass, t).playhead)).toEqual([0, 0, 0, 1]);
  });

  it("glides from the shot before to the next, then moves as the shot says, and the cycle loops on", () => {
    const pass = openingPass(film);
    const [, lift] = pass.shots;
    expect(at(pass, 0).pose).toEqual(shotPose(bases[0]!, "orbit", 0, sky));
    const middle = at(pass, (lift!.start + lift!.arrive) / 2);
    expect(middle).toMatchObject({ shot: 1, leaves: 0 });
    expect(middle.pose).not.toEqual(shotPose(bases[1]!, "push", 0, sky));
    expect(at(pass, lift!.end)).toMatchObject({ pose: shotPose(bases[1]!, "push", 1, sky), through: 1 });
    expect(at(pass, 5).playhead).toBeCloseTo(1);
  });

  it("cuts from shot to shot and holds still in each with less motion", () => {
    const pass = openingPass(film);
    const lift = pass.shots[1]!;
    expect(at(pass, lift.start + 0.1, true).pose).toEqual(shotPose(bases[1]!, "push", 0.5, sky));
    expect(at(pass, lift.end, true).pose).toEqual(shotPose(bases[1]!, "push", 0.5, sky));
  });

  it("jumps with the cycle to a shot that stands farther on, at once", () => {
    const pass = openingPass(filmOf([shots[0]!, { ...shots[1]!, cycle: 5 }], cycle));
    expect(at(pass, 3.9)).toMatchObject({ shot: 0 });
    expect(at(pass, 3.9).playhead).toBeCloseTo(3.9);
    expect(at(pass, 4)).toMatchObject({ shot: 1, playhead: 1.5, pose: shotPose(bases[1]!, "push", 0, sky) });
  });
});

describe("a tour that goes round again", () => {
  it("fades from its last shot to its first: each plays on while it still shows, and the machine waits at the start of the cycle", () => {
    const pass = passAgain(film, cycle);
    // The last shot is over at 8.5 s on the line, half a second into the third loop.
    expect(at(pass, 0)).toMatchObject({ shot: 1, playhead: 0.5, dark: 0, through: 1 });
    expect(at(pass, TOUR_FADE / 4)).toMatchObject({ shot: 1, playhead: 0.75, dark: 0.5 });
    expect(at(pass, (3 * TOUR_FADE) / 4)).toMatchObject({ shot: 0, playhead: 0, dark: 0.5 });
    expect(at(pass, TOUR_FADE + 1)).toMatchObject({ shot: 0, playhead: 1, dark: 0 });
    expect(pass.length).toBeCloseTo(TOUR_FADE + film.length);
  });

  it("glides on where the end meets the start of the next loop, from where the last shot looks, and the cycle never jumps", () => {
    const round = filmOf([shots[0]!, { ...shots[1]!, seconds: 5 }], cycle);
    const pass = passFrom(round, 0, hold, cycle);
    // Over at 10.5 s on the line, a glide before the next loop starts at 12 s.
    expect(pass.length).toBeCloseTo(TOUR_GLIDE + 10.5);
    expect(at(pass, pass.length - 0.001).playhead).toBeCloseTo(2.499);
    const again = passAgain(round, cycle);
    expect(at(again, 0)).toMatchObject({ pose: at(pass, pass.length - 1e-9).pose, shot: 0, leaves: 1 });
    expect([0, 1, TOUR_GLIDE, TOUR_GLIDE + 1].map((t) => at(again, t).playhead)).toEqual([2.5, 3.5, 0, 1]);
  });
});

describe("the way into a shot", () => {
  const into = (transition: TourShot["transition"]) => openingPass(filmOf([{ ...shots[0]!, seconds: 5 }, { ...shots[1]!, transition }], cycle));

  it("cuts to the next shot at once, with no glide", () => {
    const pass = into("cut");
    const lift = pass.shots[1]!;
    expect(lift.arrive).toBe(lift.start);
    expect(at(pass, lift.start - 0.01).shot).toBe(0);
    expect(at(pass, lift.start)).toMatchObject({ shot: 1, pose: shotPose(bases[1]!, "push", 0, sky), dark: 0 });
  });

  it("fades to dark on the shot before, jumps while dark, and comes back on the next shot with its words", () => {
    const pass = into("fade");
    const lift = pass.shots[1]!;
    expect(lift.arrive - lift.start).toBe(TOUR_FADE);
    const quarter = at(pass, lift.start + TOUR_FADE / 4);
    expect(quarter).toMatchObject({ shot: 0, pose: shotPose(bases[0]!, "orbit", 1, sky), through: 1 });
    expect(quarter.dark).toBeCloseTo(0.5);
    expect(at(pass, lift.start + TOUR_FADE / 2).dark).toBeCloseTo(1);
    const later = at(pass, lift.start + (3 * TOUR_FADE) / 4);
    expect(later).toMatchObject({ shot: 1, pose: shotPose(bases[1]!, "push", 0, sky) });
    expect(later.dark).toBeCloseTo(0.5);
    expect(at(pass, lift.arrive).dark).toBe(0);
  });

  it("still fades with less motion, as a fade does not move the camera", () => {
    expect(at(into("fade"), into("fade").shots[1]!.start + TOUR_FADE / 2, true).dark).toBeCloseTo(1);
  });
});

describe("the glass of a shot", () => {
  const glass = (shot: number) => [["Panel", "Post"], ["Post", "Guard"]][shot] ?? null;
  const during = (transition: TourShot["transition"], t: (lift: { start: number; arrive: number }) => number, still = false) => {
    const pass = openingPass(filmOf([{ ...shots[0]!, seconds: 5 }, { ...shots[1]!, transition }], cycle));
    return glassAt(at(pass, t(pass.shots[1]!), still), glass);
  };

  it("stays until the camera has glided away from it, as it sets off from behind it", () => {
    expect(during(undefined, ({ start }) => start - 0.1)).toEqual(["Panel", "Post"]);
    expect(during(undefined, ({ start }) => start + 0.1)).toEqual(["Panel", "Post", "Guard"]);
    expect(during(undefined, ({ arrive }) => arrive + 0.01)).toEqual(["Post", "Guard"]);
  });

  it("changes with the picture for a cut, halfway through a fade, and at once with less motion", () => {
    expect(during("cut", ({ start }) => start)).toEqual(["Post", "Guard"]);
    expect(during("fade", ({ start }) => start + TOUR_FADE / 4)).toEqual(["Panel", "Post"]);
    expect(during("fade", ({ start }) => start + (3 * TOUR_FADE) / 4)).toEqual(["Post", "Guard"]);
    expect(during(undefined, ({ start }) => start + 0.1, true)).toEqual(["Post", "Guard"]);
  });

  it("is only the shot's own on the way into the first one, and nothing where neither has any", () => {
    expect(glassAt(at(passFrom(film, 0, hold, cycle), 0.5), glass)).toEqual(["Panel", "Post"]);
    expect(glassAt({ shot: 1, leaves: 0 }, () => null)).toBeNull();
  });
});

describe("where a shot looks from", () => {
  it("gives the views as it arrives, halfway and at its end, each with the cycle's time, to find what is in the way", () => {
    const views = shotViews(film, 1, frames, cycle, false);
    expect(views).toHaveLength(3);
    expect(views[0]).toEqual({ pose: shotPose(bases[1]!, "push", 0, sky), at: 1.5, u: 0 });
    expect(views[2]!.pose.position[0]).toBeCloseTo(shotPose(bases[1]!, "push", 1, sky).position[0]!, 2);
    expect(views.map(({ u }) => u)).toEqual([0, 0.5, expect.closeTo(1, 2)]);
  });

  it("gives the view halfway three times for someone who asked for less motion, as the camera stands there all the while", () => {
    const views = shotViews(film, 1, frames, cycle, true);
    expect(views.map(({ u }) => u)).toEqual([0.5, 0.5, 0.5]);
    for (const { pose } of views) expect(pose).toEqual(shotPose(bases[1]!, "push", 0.5, sky));
  });
});

describe("a shot that sets its own camera", () => {
  const still: ShotCamera["start"] = { position: [1000, -2000, 500], target: [0, 0, 0] };

  it("dollies from its start to its end, given in mm", () => {
    const frame = cameraFrame({ start: still, end: { position: [3000, -2000, 500], target: [1000, 0, 0] } }, 0);
    const start: CameraPose = { position: [1, -2, 0.5], target: [0, 0, 0] };
    const end: CameraPose = { position: [3, -2, 0.5], target: [1, 0, 0] };
    expect(frame(0, 0)).toEqual(start);
    expect(frame(1, 0)).toEqual(end);
    expect(frame(0.5, 0)).toEqual(dollyPose(start, end, 0.5));
  });

  it("moves with the thing it follows, from where the thing stood as its step started", () => {
    // The pallet rides 100 mm along x for each second of the cycle.
    const follow = (id: string, seconds: number) => (id === "pallet" ? [seconds / 10, 0, 0] : null);
    const frame = cameraFrame({ start: still, end: still, follow: "pallet" }, 2, follow);
    expect(frame(0, 2).position).toEqual([1, -2, 0.5]);
    const later = frame(0.5, 5);
    expect(later.position[0]).toBeCloseTo(1.3);
    expect(later.target[0]).toBeCloseTo(0.3);
  });

  it("stays where its poses say when the thing's place is not known", () => {
    const frame = cameraFrame({ start: still, end: still, follow: "lost" }, 0, () => null);
    expect(frame(1, 3).position).toEqual([1, -2, 0.5]);
  });
});

describe("what a camera follows", () => {
  // An arm 1 m long turns a quarter round the z axis at its foot in its 1 s step; its gripper is at its far end.
  const arm = mergeProposal(null, "p001", {
    belts: [],
    groups: [{ id: "arm", name: "Arm", parts: ["/m/arm"], evidence: "a hinge", sure: "high", kind: "turn", axis: [0, 0, 1], origin: [0, 0, 0], travel: 90, modelledAt: 0 }],
    stations: [],
    cycle: [{ id: "swing", do: "move", group: "arm", to: 90, start: { first: true }, time: 1, why: "swings" }],
  });
  const boxes = new Map<string, DrawnBox>([["arm", [[0, -10, 0], [1000, 10, 20]]]]);
  const close = (point: readonly number[] | null, to: readonly number[]) => to.forEach((at, axis) => expect(point?.[axis]).toBeCloseTo(at));

  it("follows a group by the middle of its box", () => {
    close(followOf(arm, boxes)("arm", 1), [0, 0.5, 0.01]);
  });

  /** The gripper is drawn at the arm's far end. */
  const gripper: DrawnBox = [[950, -50, 0], [1050, 50, 20]];

  it("follows a part inside a group from where it is drawn, round with its group", () => {
    const follow = followOf(arm, boxes, () => gripper);
    close(follow("/m/arm/gripper", 0), [1, 0, 0.01]);
    close(follow("/m/arm/gripper", 1), [0, 1, 0.01]);
  });

  it("follows the group's middle for a part the machine no longer has, and nothing for one that no group moves", () => {
    const follow = followOf(arm, boxes, () => null);
    close(follow("/m/arm/gripper", 1), [0, 0.5, 0.01]);
    expect(follow("/m/frame", 1)).toBeNull();
  });

  it("finds a part that no group moves where it is drawn, once, for a walk to look at", () => {
    const measured: string[] = [];
    const follow = followOf(arm, boxes, (path) => (measured.push(path), [[1500, -500, 0], [2500, 500, 2000]]));
    close(follow("/m/frame", 0), [2, 0, 1]);
    close(follow("/m/frame", 1), [2, 0, 1]);
    expect(measured).toEqual(["/m/frame"]);
  });

  it("takes a camera set for one moment along to where the group stands at another, in whole mm", () => {
    const at = { position: [1000, -2000, 500] as [number, number, number], target: [500, 0, 10] as [number, number, number] };
    // The arm's middle goes from half a metre along X to half a metre along Y.
    expect(alongWith(at, followOf(arm, boxes), "arm", 0, 1)).toEqual({ position: [500, -1500, 500], target: [0, 500, 10] });
    expect(alongWith(at, followOf(arm, boxes), "/m/frame", 0, 1)).toBe(at);
    expect(alongWith(at, undefined, "arm", 0, 1)).toBe(at);
  });
});
