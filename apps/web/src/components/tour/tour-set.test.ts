import { type DrawnBox, EMPTY_MOTION, type MotionFile, type ShotWalk, timing, type TourShot } from "@kinemate/schema";
import type { CameraPose, PreviewHandle } from "@kinemate/viewer";
import { describe, expect, it } from "vitest";
import { tourSet } from "./tour-set";

const finding = { evidence: "Seen", sure: "high" as const };
/** Pallets on a belt: one with a carton on it, one that waits on the ground, and a copy, which has no parts of its own. */
const motion: MotionFile = {
  ...EMPTY_MOTION,
  belts: [{ id: "infeed", name: "Infeed", parts: ["Line/Infeed"], ...finding, direction: [1, 0, 0], surface: 700, speed: 100 }],
  groups: [
    { id: "pallet", name: "Pallet", parts: ["Line/Pallet:1"], ...finding, kind: "carried", on: "infeed", copies: [{ id: "next", at: "Start" }] },
    { id: "carton", name: "Carton", parts: ["Line/Carton:1"], ...finding, kind: "carried", on: "pallet" },
    { id: "waiting", name: "Waiting", parts: ["Line/Pallet:2"], ...finding, kind: "carried" },
  ],
  stations: [{ name: "Start", at: [0, 0, 700] }],
  steps: [{ id: "run", do: "run", belt: "infeed", start: { first: true }, time: 4, by: "you" }],
};
const shots: TourShot[] = [
  { id: "whole", title: "Line", from: [-1, -1, 1], move: "orbit", seconds: 6 },
  { id: "infeed", title: "Infeed", from: [0, -1, 1], move: "slide", step: "run", seconds: 6 },
];
/** The tour hides nothing. */
const hidden = { fasteners: [] };
const hiddenAs: PreviewHandle["hiddenAs"] = (_, run) => run();
const pose: CameraPose = { position: [0, -5, 1], target: [0, 0, 1] };

/** What the made tour becomes, with a 3D view that sees everything from the first side it is asked for. */
function settled(view: Partial<PreviewHandle> | null) {
  const stage = view && ({ shotOf: () => pose, shotsOf: (_, sides) => sides.map(() => pose), clearWay: () => ({ way: 0, glass: [] }), fliesPast: () => false, hiddenAs, ...view } satisfies Partial<PreviewHandle>);
  const { settle } = tourSet({ view: { current: stage as PreviewHandle | null }, motion, placement: { up: "z", front: "-y" }, timing: timing(motion.steps), hidden });
  const work = settle(shots);
  /** What each step gave: the shot it looked along, or nothing. */
  const steps: (TourShot | undefined)[] = [];
  for (let next = work.next(); ; next = work.next()) {
    if (next.done) return { shots: next.value, steps };
    steps.push(next.value);
  }
}

describe("what a shot that walks goes through", () => {
  const walk = { points: [{ at: [0, -8000, 0] }, { at: [0, -4000, 0], looks: "carton" }], eye: 1600 } as ShotWalk;
  const shot: TourShot = { ...shots[0]!, move: "hold", camera: walk, seeThrough: "auto" };
  const views = [0, 2, 4].map((at) => ({ pose, at, u: at / 4 }));

  /** A 3D view with a gate two metres on, and the parts `before` what it is asked about: a post. */
  function filmed(before = ["Line/Post"]) {
    const asked = { walks: [] as number[][], apart: [] as (readonly string[] | undefined)[], looks: [] as (readonly string[])[] };
    const stage = {
      hiddenAs,
      floorUnder: (point: readonly number[]) => point,
      walksInto(places: readonly (readonly number[])[], tall: number, at: number, apart?: readonly string[]) {
        asked.walks.push([places[0]![1]!, places.at(-1)![1]!, tall, at]);
        asked.apart.push(apart);
        return places.flatMap((place, near) => (place[1] === -6 ? [{ path: "Line/Gate", near }, { path: "Line/Carton:1/Label", near }] : []));
      },
      inTheWayOf: (views: readonly { paths: readonly string[] }[]) => (asked.looks.push(...views.map(({ paths }) => paths)), before),
    } as unknown as PreviewHandle;
    return { asked, ...tourSet({ view: { current: stage }, motion, placement: { up: "z", front: "-y" }, timing: timing(motion.steps), hidden }) };
  }

  it("is found a head over its eye height, with the machine as it stands when the walk is there", () => {
    const { walksInto, asked } = filmed();
    expect(walksInto(shot, views).map(({ path }) => path)).toEqual(["Line/Gate", "Line/Carton:1/Label"]);
    expect(walksInto(shot, views)[0]!.share).toBeCloseTo(0.5, 1);
    asked.walks.splice(3);
    expect(asked.walks).toEqual([[-8, -7, 0], [-7, -5, 2], [-5, -4, 4]].map(([from, to, at]) => [from, to, expect.closeTo(1.7, 6), at]));
    // One that doesn't walk goes through nothing.
    expect(walksInto(shots[0]!, views)).toEqual([]);
  });

  it("turns see-through with Auto, with what stands in front of what it looks at, and not of what lies straight ahead", () => {
    const { glassOf, asked } = filmed();
    // It goes through the carton's label too, but that is what it looks at.
    expect(glassOf(shot, () => views)).toEqual(["Line/Post", "Line/Gate"]);
    expect(asked.apart).toEqual([["Line/Carton:1"], ["Line/Carton:1"], ["Line/Carton:1"]]);
    // It looks at the carton only as it gets there.
    expect(asked.looks).toEqual([["Line/Carton:1"]]);
    expect(glassOf({ ...shot, seeThrough: ["Line/Gate"] }, () => views)).toEqual(["Line/Gate"]);
    expect(glassOf({ ...shot, seeThrough: undefined }, () => views)).toBeNull();
  });

  it("keeps solid what it looks at first, also where that stands in front of what it looks at next", () => {
    const { glassOf } = filmed(["Line/Pallet:1/Deck", "Line/Post"]);
    const past = { ...walk, points: [{ ...walk.points[0]!, looks: "pallet" }, ...walk.points.slice(1)] } as ShotWalk;
    expect(glassOf({ ...shot, camera: past }, () => views)).toEqual(["Line/Post", "Line/Gate"]);
  });

  it("looks from halfway all the while for someone who asked for less motion", () => {
    const { glassOf, asked } = filmed();
    const nearer = { ...walk, points: [walk.points[0]!, { at: [0, -7000, 0], looks: "waiting" }, walk.points[1]!] } as ShotWalk;
    glassOf({ ...shot, camera: nearer }, () => views.map((view) => ({ ...view, u: 0.2 })));
    expect(asked.looks).toEqual([["Line/Pallet:2"], ["Line/Pallet:2"], ["Line/Pallet:2"]]);
  });
});

describe("a camera that holds still on a thing", () => {
  const box: DrawnBox = [[0, 0, 0], [1000, 1000, 1000]];
  const framed: (readonly string[])[] = [];
  const stage = { hiddenAs, playhead: () => 0, shotOf: (paths: readonly string[]) => (framed.push(paths), pose) } as unknown as PreviewHandle;
  const { holdOn } = tourSet({ view: { current: stage }, motion, placement: { up: "z", front: "-y" }, timing: timing(motion.steps), hidden, boxes: new Map([["pallet", box], ["carton", box], ["waiting", box]]) });

  it("frames the parts of a group or a carried thing, and a part by its path", () => {
    framed.length = 0;
    const [pallet, post] = [holdOn("pallet", [0, -1, 0]), holdOn("Line/Post", [0, -1, 0])];
    expect(framed).toEqual([["Line/Pallet:1"], ["Line/Post"]]);
    expect(pallet).toEqual(post);
  });

  it("frames a part the film leaves out too, so a new shot of it aims at it", () => {
    let out: readonly string[] = ["Line/Post"];
    const hiding: PreviewHandle["hiddenAs"] = ({ hides }, run) => {
      const before = out;
      out = hides;
      try {
        return run();
      } finally {
        out = before;
      }
    };
    const sees = { ...stage, hiddenAs: hiding, shotOf: (paths: readonly string[]) => (paths.every((path) => out.includes(path)) ? null : pose) } as unknown as PreviewHandle;
    const set = tourSet({ view: { current: sees }, motion, placement: { up: "z", front: "-y" }, timing: timing(motion.steps), hidden: { hides: ["Line/Post"], fasteners: ["Line/Bolt"] } });
    expect(set.holdOn("Line/Post", [0, -1, 0])).not.toBeNull();
  });

  it("frames a copy as the thing it copies, from where the copy stands", () => {
    framed.length = 0;
    const [original, copy] = [holdOn("pallet", [0, -1, 0])!, holdOn("next", [0, -1, 0])!];
    expect(framed).toEqual([["Line/Pallet:1"], ["Line/Pallet:1"]]);
    // The copy waits with its middle at the station, at x 0 and y 0: half a metre from the one it copies.
    expect(copy.target[0] - original.target[0]).toBeCloseTo(-0.5);
    expect(copy.position[1] - original.position[1]).toBeCloseTo(-0.5);
  });
});

describe("the made tour, once the 3D view looked along it", () => {
  it("shows what a belt carries with it, and what stands on that, but nothing that isn't on it", () => {
    expect(settled({}).shots).toEqual([shots[0], { ...shots[1], parts: ["Line/Infeed", "Line/Pallet:1", "Line/Carton:1"] }]);
  });

  it("asks for each side once, the shot's own first", () => {
    const asked: (readonly number[])[][] = [];
    settled({ shotsOf: (_, sides) => (asked.push([...sides]), sides.map(() => pose)) });
    expect(asked).toHaveLength(1);
    expect(asked[0]![0]).toEqual([0, -1, 1]);
    expect(new Set(asked[0]!.map(String)).size).toBe(9);
    expect(asked[0]).toHaveLength(9);
  });

  it("gives each shot as soon as it is looked along, then takes a step for each frame and each glide, so the page can draw in between", () => {
    const { shots: tour, steps } = settled({ fliesPast: () => true });
    expect(tour).toMatchObject([{ id: "whole" }, { id: "infeed", transition: "cut" }]);
    expect(steps.map((shot) => shot?.id)).toEqual(["whole", "infeed", undefined, undefined, undefined]);
    // What it gives early is the shot as it will be, but for the way into it.
    expect({ ...steps[1], transition: "cut" }).toEqual(tour![1]);
  });

  it("is not there without a 3D view", () => {
    expect(settled(null).shots).toBeNull();
  });
});
