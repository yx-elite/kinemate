import { type DrawnBox, mergeProposal, type ShotCamera, timing, TOUR_FADE, TOUR_GLIDE, type TourShot } from "@kinemate/schema";
import { type CameraPose, dollyPose, shotPose } from "@kinemate/viewer";
import { describe, expect, it } from "vitest";
import { cameraFrame, clearShot, followOf, glassAt, momentOf, passOf, type ShotFrame, shotViews, withCuts } from "./tour-path";

const steps = [
  { id: "up", start: { first: true as const }, time: 2 },
  { id: "down", start: { after: "up" }, time: 2 },
];
const cycle = timing(steps);
const shots: TourShot[] = [
  { id: "a", title: "Whole", from: [1, -1, 1], move: "orbit", seconds: 4 },
  { id: "b", title: "Lift", from: [-1, -1, 1], move: "push", step: "down", seconds: 3 },
];
const bases: CameraPose[] = [
  { position: [4, -4, 4], target: [0, 0, 0] },
  { position: [-2, -2, 2], target: [0, 0, 1] },
];
const hold: CameraPose = { position: [10, 0, 0], target: [0, 0, 0] };
const sky = [0, 0, 1];
const frames: ShotFrame[] = shots.map((shot, n) => (u) => shotPose(bases[n]!, shot.move, u, sky));
const at = (pass: ReturnType<typeof passOf>, t: number, still = false) => momentOf(pass, t, frames, cycle, still);

describe("the cuts of a tour", () => {
  it("cuts where the glide flies past a part, and looks along the whole way there with the cycle halfway", () => {
    const looked: [readonly CameraPose[], number][] = [];
    const cut = withCuts(shots, frames, cycle, (way, seconds) => looked.push([way, seconds]) > 0);
    expect(cut.map(({ transition }) => transition)).toEqual([undefined, "cut"]);
    const [[way, seconds]] = looked as [(typeof looked)[0]];
    expect(looked).toHaveLength(1);
    expect(way[0]!.position[0]).toBeCloseTo(shotPose(bases[0]!, "orbit", 1, sky).position[0]);
    expect(way.at(-1)!.position[0]).toBeCloseTo(shotPose(bases[1]!, "push", 0, sky).position[0]);
    // The camera gets there half a second before the step "down" starts at 2 s.
    expect(seconds).toBeCloseTo(1.5 - TOUR_GLIDE / 2);
  });

  it("looks at a glide with the cycle where it stands once the glides before it are cuts", () => {
    const looked: number[] = [];
    const [whole, lift] = shots as [TourShot, TourShot];
    const three = [whole, { ...lift, step: undefined }, { ...whole, id: "c" }];
    withCuts(three, [...frames, frames[0]!], cycle, (_, seconds) => looked.push(seconds) > 0);
    // The second shot comes at 4 s and lasts 3 s, with no glide before it: the third glide is halfway 0.75 s later, in the second time round of 4 s.
    expect(looked).toEqual([4 + TOUR_GLIDE / 2 - 4, 7 + TOUR_GLIDE / 2 - 4]);
  });

  it("leaves a free glide and a fade as they are", () => {
    expect(withCuts(shots, frames, cycle, () => false)).toEqual(shots);
    const fading = shots.map((shot) => ({ ...shot, transition: "fade" as const }));
    expect(withCuts(fading, frames, cycle, () => true)).toEqual(fading);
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
    const pass = passOf(shots, 1, cycle, hold);
    expect(pass.order).toEqual([1]);
    expect(pass.times.shots[0]).toEqual({ start: 0, arrive: 0, end: 0 });
    expect(at(pass, 0)).toMatchObject({ pose: hold, shot: 1, through: 0 });
  });

  it("sets the cycle where the first shot of a step gets there half a second before its step starts", () => {
    const pass = passOf(shots, 1, cycle, hold);
    const lift = pass.times.shots[1]!;
    expect(lift.arrive).toBeCloseTo(TOUR_GLIDE);
    // The step "down" starts at 2 s; the camera gets there 0.5 s before.
    expect(at(pass, lift.arrive).playhead).toBeCloseTo(1.5);
  });

  it("glides from the shot before to the next, then moves as the shot says, and the cycle loops on", () => {
    const pass = passOf(shots, 0, cycle, hold, 0);
    const [, whole, lift] = pass.times.shots;
    expect(at(pass, whole!.arrive).pose).toEqual(shotPose(bases[0]!, "orbit", 0, sky));
    const middle = at(pass, (lift!.start + lift!.arrive) / 2);
    expect(middle.shot).toBe(1);
    expect(middle.pose).not.toEqual(shotPose(bases[1]!, "push", 0, sky));
    expect(at(pass, lift!.end).pose).toEqual(shotPose(bases[1]!, "push", 1, sky));
    expect(at(pass, lift!.end).through).toBe(1);
    expect(at(pass, 9).playhead).toBeCloseTo(9 % 4);
  });

  it("cuts from shot to shot and holds still in each with less motion", () => {
    const pass = passOf(shots, 0, cycle, hold, 0);
    const lift = pass.times.shots[2]!;
    expect(at(pass, lift.start + 0.1, true).pose).toEqual(shotPose(bases[1]!, "push", 0.5, sky));
    expect(at(pass, lift.end, true).pose).toEqual(shotPose(bases[1]!, "push", 0.5, sky));
  });
});

describe("the way into a shot", () => {
  const into = (transition: TourShot["transition"]) => passOf([shots[0]!, { ...shots[1]!, transition }], 0, cycle, hold, 0);

  it("cuts to the next shot at once, with no glide", () => {
    const pass = into("cut");
    const lift = pass.times.shots[2]!;
    expect(lift.arrive).toBe(lift.start);
    expect(at(pass, lift.start - 0.01).shot).toBe(0);
    expect(at(pass, lift.start)).toMatchObject({ shot: 1, pose: shotPose(bases[1]!, "push", 0, sky), dark: 0 });
  });

  it("fades to dark on the shot before, jumps while dark, and comes back on the next shot with its words", () => {
    const pass = into("fade");
    const lift = pass.times.shots[2]!;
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
    expect(at(into("fade"), into("fade").times.shots[2]!.start + TOUR_FADE / 2, true).dark).toBeCloseTo(1);
  });
});

describe("the glass of a shot", () => {
  const glass = (shot: number) => [["Panel", "Post"], ["Post", "Guard"]][shot] ?? null;
  const during = (transition: TourShot["transition"], t: (lift: { start: number; arrive: number }) => number, still = false) => {
    const pass = passOf([shots[0]!, { ...shots[1]!, transition }], 0, cycle, hold, 0);
    return glassAt(at(pass, t(pass.times.shots[2]!), still), glass);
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
    expect(glassAt(at(passOf(shots, 0, cycle, hold, 0), 0.5), glass)).toEqual(["Panel", "Post"]);
    expect(glassAt({ shot: 1, leaves: 0 }, () => null)).toBeNull();
  });
});

describe("where a shot looks from", () => {
  it("gives the views as it arrives, halfway and at its end, each with the cycle's time, to find what is in the way", () => {
    const pass = passOf(shots, 0, cycle, hold, 0);
    const lift = pass.times.shots[2]!;
    const views = shotViews(pass, 1, frames, cycle, false);
    expect(views).toHaveLength(3);
    expect(views[0]).toEqual({ pose: shotPose(bases[1]!, "push", 0, sky), at: at(pass, lift.arrive).playhead });
    expect(views[2]!.pose.position[0]).toBeCloseTo(shotPose(bases[1]!, "push", 1, sky).position[0]!, 2);
    expect(shotViews(pass, 5, frames, cycle, false)).toEqual([]);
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

  it("follows a part inside a group from where the 3D view finds it, round with its group", () => {
    // The view finds the gripper with the arm turned all the way: it is drawn at the arm's far end.
    const follow = followOf(arm, boxes, () => ({ middle: [0, 1, 0.01], seconds: 1 }));
    close(follow("/m/arm/gripper", 0), [1, 0, 0.01]);
    close(follow("/m/arm/gripper", 1), [0, 1, 0.01]);
  });

  it("follows the group's middle while none of the part shows, and nothing for a part no group moves", () => {
    const follow = followOf(arm, boxes, () => null);
    close(follow("/m/arm/gripper", 1), [0, 0.5, 0.01]);
    expect(follow("/m/frame", 1)).toBeNull();
  });

  it("keeps following the group's middle once it stood in, so the camera never jumps when the part shows again", () => {
    let shows = false;
    const follow = followOf(arm, boxes, () => (shows ? { middle: [0, 1, 0.01], seconds: 1 } : null));
    const before = follow("/m/arm/gripper", 1);
    shows = true;
    expect(follow("/m/arm/gripper", 1)).toEqual(before);
  });
});
