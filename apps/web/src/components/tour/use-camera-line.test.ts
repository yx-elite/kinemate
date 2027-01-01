import { applyChanges, type DrawnBox, dollyOf, draftOf, EMPTY_MOTION, filmOf, FIRST_CYCLE, type LookFile, type MotionChange, type MotionFile, onLine, playheadAt, type ProposalListed, type ShotCamera, timing as timingOf, type Tours, type TourShot } from "@kinemate/schema";
import type { CameraPose, PreviewHandle } from "@kinemate/viewer";
import { setLocale } from "@kinemate/words";
import { useMemo } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHistory } from "@/components/model/use-history";
import { NUDGE, nudged, removal } from "@/components/motion/timeline/layout";
import { useMotion } from "@/components/motion/use-motion";
import { followOf } from "@/lib/tour-follow";
import { type MotionBody, savedTo } from "@/testing/motion-file";
import { openPage } from "@/testing/open-page";
import { tourSet } from "./tour-set";
import { useCameraLine } from "./use-camera-line";
import { useShowcase } from "./use-showcase";

/** motion.json and the draft you may accept as the helper holds them, the tours as the page saved them last, and which saves it refuses. */
const helper: { motion: MotionFile; draft?: ProposalListed; tours?: LookFile["tours"]; refuses: ("motion" | "tour")[] } = { motion: undefined as never, refuses: [] };
/** What the page said went wrong since this was asked last. */
const said = vi.hoisted(() => ({ words: [] as string[], now: () => said.words.splice(0) }));
vi.mock("sonner", () => ({ toast: { error: (words: string) => said.words.push(words) } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/window-id", () => ({ windowId: () => "window-1" }));
vi.mock("@/lib/api", () => ({
  api: {
    get: async () => helper.motion,
    post: async (path: string, _shape: unknown, body: Partial<MotionBody> & { tours?: LookFile["tours"] }) => {
      const { changes, accept } = body;
      if (helper.refuses.includes(changes ? "motion" : "tour")) throw new Error(`No ${changes ? "motion" : "tour"} saved.`);
      if (changes || accept) {
        const { file, answer } = savedTo(helper.motion, path, { ...body, changes: changes ?? [] }, (was) => draftOf(was, helper.draft)!);
        helper.motion = file as MotionFile;
        return answer;
      }
      helper.tours = body.tours;
    },
  },
}));

const finding = { evidence: "Seen", sure: "high" as const };
/** A gripper that goes 1 m along X from 4 to 6 s, and on to 3 m from 10 to 14 s, and a door that opens before and shuts between. */
const motion: MotionFile = {
  ...EMPTY_MOTION,
  groups: [
    { id: "gripper", name: "Gripper", parts: ["Cell/Gripper"], ...finding, kind: "slide", axis: [1, 0, 0], travel: 3000, modelledAt: 0 },
    { id: "door", name: "Door", parts: ["Cell/Door"], ...finding, kind: "slide", axis: [0, 1, 0], travel: 100, modelledAt: 0 },
  ],
  steps: [
    { id: "open", do: "move", group: "door", to: 100, profile: "smooth", start: { first: true }, time: 4, by: "you" },
    { id: "near", do: "move", group: "gripper", to: 1000, profile: "smooth", start: { after: "open" }, time: 2, by: "you" },
    { id: "shut", do: "move", group: "door", to: 0, profile: "smooth", start: { after: "near" }, time: 4, by: "you" },
    { id: "far", do: "move", group: "gripper", to: 3000, profile: "smooth", start: { after: "shut" }, time: 4, by: "you" },
  ],
};
const boxAt = (x: number): DrawnBox => [[x - 100, -100, 900], [x + 100, 100, 1100]];
const boxes = new Map([["gripper", boxAt(0)], ["door", boxAt(5000)]]);
const placement = { up: "z", front: "-y" } as const;
const pose: CameraPose = { position: [0, -4, 1], target: [0, 0, 1] };
const stage = { playhead: () => 0, setPlayhead: () => {}, pose: () => pose, shotOf: () => pose, measure: () => null, setGlass: () => {}, setFilmHiding: () => {}, hiddenAs: (_: unknown, run: () => unknown) => run(), steer: () => {} } as unknown as PreviewHandle;
const view = { current: stage };
/** No parts hide as a group. */
const fasteners: readonly string[] = [];

/** The Motion page with the tour `shots`, and the tours `others` after it, in the window that builds. It shows Kinora's draft `newest`, if there is one. */
async function tourPage(shots: TourShot[], newest?: ProposalListed, others: Tours = [], cycle?: string) {
  let tours = [{ id: "film", shots }, ...others];
  helper.draft = newest;
  const goesAlong: { current?: ReturnType<typeof useShowcase>["goAlong"] } = {};
  const page = await openPage(() => {
    const history = useHistory(true);
    const { draft } = helper;
    const motion = useMotion("w", "m", useMemo(() => (draft ? [draft] : []), [draft]), true, history, { you: "Ben", onChange: (was, now, drafted) => goesAlong.current?.(was, now, drafted, cycle ?? FIRST_CYCLE) });
    const showcase = useShowcase({ view, motion: motion.motion, savedMotion: motion.saved, cycle, placement, name: "Cell", saved: tours, lookApi: { path: "look" }, canEdit: true, history, ready: true, boxes, fasteners });
    goesAlong.current = showcase.goAlong;
    const line = useCameraLine({ view, showcase, on: true, selected: null, clears: 0, look: "", nameOf: (path) => path, asked: null, leads: false });
    return { history, motion, showcase, line };
  });
  return {
    does: (what: (now: typeof page.now) => unknown) => page.does(() => what(page.now)),
    /** Kinora hands in the draft `next`. */
    getsDraft: (next: ProposalListed) => ((helper.draft = next), page.draws()),
    /** The page is read again, and look.json holds `next`. */
    isSent: (next: Tours) => ((tours = next as typeof tours), page.draws()),
    history: () => page.now.history,
    motion: () => page.now.motion.saved!,
    shots: () => page.now.showcase.own!,
    open: () => page.now.showcase.tour,
    chosen: () => page.now.line.chosenShot,
    /** Where the camera of the shot `id` looks along X, `into` seconds after the film got to it, in metres, or how far beside the `thing`. */
    looksAt(id: string, into = 0, thing?: string) {
      const { motion, own } = { motion: page.now.motion.motion!, own: page.now.showcase.own! };
      const timing = timingOf(motion.steps);
      const line = onLine(own, timing);
      const shot = filmOf(line, timing).shots.find((one) => one.shot.id === id)!;
      const { framesOf } = tourSet({ view, motion, placement, timing, boxes, hidden: { fasteners } });
      const playhead = playheadAt(shot.line + into, timing.cycle);
      return framesOf([shot.shot])![0]!(into / (shot.end - shot.arrive), playhead).target[0]! - (thing ? followOf(motion, boxes)(thing, playhead)![0]! : 0);
    },
  };
}

/** A camera 2 m beside the point `x` metres along X, looking at it. */
const beside = (x: number): ShotCamera["start"] => ({ position: [x * 1000, -2000, 1000], target: [x * 1000, 0, 1000] });
/** What **Follow in a new shot** makes of the gripper with the playhead at 7 s, where it stands at 1 m: of no step, so its view is kept as for 0 s. */
const follows: TourShot = { id: "f", title: "Gripper", from: [0, -1, 0], move: "hold", seconds: 3, at: 7, camera: { start: beside(0), end: beside(0), follow: "gripper" } };

/** It starts with the gripper's second move, where the gripper stands at 1 m. */
const far: TourShot = { ...follows, step: "far", at: 9.5, camera: { start: beside(1), end: beside(1), follow: "gripper" } };
/** The gripper's first move ends at `to` mm. */
const near = (to: number): MotionChange => ({ change: "step", step: { ...motion.steps[1]!, to } as MotionFile["steps"][number] });

// A pretend clock: on the real one, a save of a test that ended could land in the next, on a busy computer. `isSaved` lets the time pass until the last change is saved, or refused, so the next is an undo step of its own.
beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }));
afterEach(() => void vi.useRealTimers());
const isSaved = () => vi.advanceTimersByTime(500);

/** A draft of Kinora's that lacks the last step. */
const draft = { id: "p002", proposal: { belts: [], groups: motion.groups, stations: [], cycle: motion.steps.slice(0, 3) } } as unknown as ProposalListed;

beforeEach(() => {
  setLocale("en");
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  Object.assign(helper, { motion, tours: undefined, refuses: [] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  expect(said.now()).toEqual([]);
});

describe("a shot that follows a thing", () => {
  it.each(["hold", "push", "orbit"] as const)("films from where it started once it does another move: %s", async (move) => {
    const page = await tourPage([follows]);
    expect(page.looksAt("f")).toBeCloseTo(1);
    await page.does(({ line }) => line.setMove("f", move));
    expect(page.shots()[0]!.move).toBe(move);
    expect(dollyOf(page.shots()[0]!)?.follow).toBeUndefined();
    expect(page.looksAt("f")).toBeCloseTo(1);
  });

  it("starts from where it did once it follows another thing", async () => {
    const page = await tourPage([follows]);
    await page.does(({ line }) => line.setFollow("f", "door"));
    expect(dollyOf(page.shots()[0]!)?.follow).toBe("door");
    expect(page.looksAt("f")).toBeCloseTo(1);
  });
});

describe("a shot that follows a thing, once the motion changes", () => {
  const without = (id: string) => removal(motion.steps, timingOf(motion.steps).times, id);

  it.each([
    ["the step it starts with is deleted", without("far")],
    ["an earlier move of the thing is deleted", without("near")],
    ["an earlier move of the thing ends somewhere else", [near(500)]],
  ])("still looks at it after %s, and one Undo brings both back", async (_, changes) => {
    const page = await tourPage([far]);
    expect(page.looksAt("f", 1, "gripper")).toBeCloseTo(0);
    await page.does(({ motion }) => expect(motion.change(changes)).toBe(true));
    expect(page.looksAt("f", 1, "gripper")).toBeCloseTo(0);
    await page.does(({ history }) => history.undo());
    expect(page.motion()).toEqual(motion);
    expect(page.shots()).toEqual([far]);
    expect(page.history().canUndo).toBe(false);
    await page.does(({ history }) => history.redo());
    expect(page.looksAt("f", 1, "gripper")).toBeCloseTo(0);
  });

  it("still looks at it after Kinora deleted the step, and is as it was once you undo that in the chat", async () => {
    const page = await tourPage([far]);
    helper.motion = applyChanges(motion, without("far"));
    await page.does(({ motion: now }) => now.took({ made: { steps: [{ id: "far", before: motion.steps[3]!, after: null }], groups: [] } }));
    expect(page.motion().steps).toHaveLength(3);
    expect(page.looksAt("f", 1, "gripper")).toBeCloseTo(0);
    helper.motion = motion;
    await page.does(({ motion: now }) => now.took({ after: motion }));
    expect(page.shots()).toEqual([far]);
  });

  it("leaves the tour alone when the thing stands where it did as the shot starts", async () => {
    const page = await tourPage([far]);
    const quicker = { ...motion.steps[3]!, time: 2 } as MotionFile["steps"][number];
    await page.does(({ motion: now }) => expect(now.change([{ change: "step", step: quicker }])).toBe(true));
    expect(page.shots()[0]).toBe(far);
  });

  describe("and a save is refused", () => {
    const slower: MotionChange = { change: "step", step: { ...motion.steps[0]!, time: 5 } as MotionFile["steps"][number] };

    it("goes back with the motion, and Redo makes both again", async () => {
      const page = await tourPage([far]);
      helper.refuses = ["motion"];
      await page.does(({ motion: now }) => now.change([near(500)]));
      await page.does(isSaved);
      expect(said.now()).toEqual(["No motion saved."]);
      expect(page.motion()).toEqual(motion);
      expect(page.shots()).toEqual([far]);
      expect(helper.tours?.[0]?.shots).toEqual([far]);
      expect([page.history().canUndo, page.history().canRedo]).toEqual([false, true]);
      helper.refuses = [];
      await page.does(({ history }) => history.redo());
      expect(page.motion().steps[1]).toMatchObject({ to: 500 });
      expect(page.looksAt("f", 1, "gripper")).toBeCloseTo(0);
    });

    it("films the thing where Kinora's change, which went in first, leaves it", async () => {
      const page = await tourPage([far]);
      helper.motion = applyChanges(motion, [near(800)]);
      await page.does(({ motion: now }) => now.change([near(500)]));
      await page.does(isSaved);
      expect(said.now()).toEqual(["The motion changed elsewhere."]);
      expect(page.motion()).toEqual(helper.motion);
      expect(page.looksAt("f", 1, "gripper")).toBeCloseTo(0);
    });

    it("takes back one change with one Undo when only the tour's save was refused", async () => {
      const page = await tourPage([far]);
      await page.does(({ motion: now }) => now.change([slower]));
      // The next change is an undo step of its own.
      await page.does(isSaved);
      const first = page.motion();
      helper.refuses = ["tour"];
      await page.does(({ motion: now }) => now.change([near(500)]));
      await page.does(isSaved);
      expect(said.now()).toEqual(["No tour saved."]);
      expect(page.shots()).toEqual([far]);
      helper.refuses = [];
      await page.does(({ history }) => history.undo());
      expect(page.motion()).toEqual(first);
      expect(page.looksAt("f", 1, "gripper")).toBeCloseTo(0);
      await page.does(({ history }) => history.redo());
      expect(page.looksAt("f", 1, "gripper")).toBeCloseTo(0);
    });

    it("is as it was when both saves were refused", async () => {
      const page = await tourPage([far]);
      helper.refuses = ["tour", "motion"];
      await page.does(({ motion: now }) => now.change([near(500)]));
      await page.does(isSaved);
      expect(said.now()).toEqual(["No motion saved.", "No tour saved."]);
      expect(page.motion()).toEqual(motion);
      expect(page.shots()).toEqual([far]);
    });
  });
});

describe("two tours", () => {

  it("both have their cameras go along with a thing as the motion changes, also the one that isn't open", async () => {
    const page = await tourPage([follows], undefined, [{ id: "clip", shots: [far] }]);
    await page.does(({ motion: now }) => now.change([near(500)]));
    await page.does(isSaved);
    expect(helper.tours?.[1]?.shots?.[0]?.camera).toMatchObject({ start: beside(0.5), follow: "gripper" });
    await page.does(({ history }) => history.undo());
    await page.does(isSaved);
    expect(helper.tours?.[1]?.shots).toEqual([far]);
    expect(page.open()).toMatchObject({ id: "film" });
  });

  it("may have shots of the same id: another one opens with none of them chosen, and an Undo opens the tour it brings back", async () => {
    const page = await tourPage([follows], undefined, [{ id: "clip", shots: [{ ...follows, title: "Clip" }] }]);
    await page.does(({ line }) => line.choose("f"));
    expect(page.chosen()).toMatchObject({ title: "Gripper" });
    await page.does(({ showcase }) => showcase.open("clip"));
    expect(page.chosen()).toBeNull();
    await page.does(({ line }) => line.change("f", { title: "Another" }));
    await page.does(isSaved);
    expect(helper.tours?.map(({ shots }) => shots?.[0]?.title)).toEqual(["Gripper", "Another"]);
    await page.does(({ showcase }) => showcase.open("film"));
    await page.does(({ history }) => history.undo());
    expect(page.open()).toMatchObject({ id: "clip", shots: [{ title: "Clip" }] });
  });
});

describe("a shot that follows a thing, and a draft of Kinora's that ends an earlier move of the thing somewhere else", () => {
  const nearer = { id: "p002", proposal: { belts: [], groups: motion.groups, stations: [], cycle: motion.steps.map((step) => (step.id === "near" ? { ...step, to: 500 } : step)) } } as unknown as ProposalListed;

  /** Its camera as you set it on the draft. */
  const set: TourShot = { ...far, camera: { start: beside(0.5), end: beside(0.5), follow: "gripper" } };

  it("stays as it is while you accept the draft, and after one more change two Undos bring both back", async () => {
    const page = await tourPage([far], nearer);
    await page.does(({ motion: now }) => now.accept());
    expect(page.motion().steps[1]).toMatchObject({ to: 500 });
    expect(page.shots()).toEqual([far]);
    await page.does(isSaved);
    await page.does(({ motion: now }) => now.change([near(800)]));
    expect(page.shots()).not.toEqual([far]);
    await page.does(isSaved);
    await page.does(({ history }) => history.undo());
    await page.does(({ history }) => history.undo());
    await page.does(isSaved);
    expect(page.motion().steps).toEqual(motion.steps);
    expect(helper.tours?.[0]?.shots).toEqual([far]);
  });

  it("still looks at it when you set it on the draft, also in a page opened later, as you accept the draft and change the move again", async () => {
    const page = await tourPage([set], nearer);
    await page.does(({ motion: now }) => now.accept());
    expect(page.looksAt("f", 1, "gripper")).toBeCloseTo(0);
    await page.does(isSaved);
    await page.does(({ motion: now }) => now.change([near(800)]));
    expect(page.looksAt("f", 1, "gripper")).toBeCloseTo(0);
  });

  it("goes back with a change of yours from before the draft came, though you undo it while the draft shows", async () => {
    const page = await tourPage([far]);
    await page.does(({ motion: now }) => now.change([near(800)]));
    expect(page.looksAt("f", 1, "gripper")).toBeCloseTo(0);
    await page.does(isSaved);
    await page.getsDraft(nearer);
    await page.does(({ history }) => history.undo());
    expect(page.motion().steps).toEqual(motion.steps);
    expect(page.shots()).toEqual([far]);
    await page.does(({ history }) => history.redo());
    expect(page.shots()).not.toEqual([far]);
  });

  it("goes back the same way when Kinora renamed the shot, or a copy of it with another step moved too", async () => {
    const copy: TourShot = { ...far, id: "g", step: "shut" };
    const page = await tourPage([copy, far]);
    await page.does(({ motion: now }) => now.change([near(800)]));
    await page.does(isSaved);
    const [before] = structuredClone(page.shots().filter(({ id }) => id === "f")) as [TourShot];
    await page.does(({ showcase }) => showcase.took({ tour: "film", shots: [{ id: "f", before, after: { ...before, title: "Renamed" } }], hides: [] }));
    await page.getsDraft(nearer);
    await page.does(({ motion: now }) => now.took({ after: motion }));
    expect(page.motion().steps).toEqual(motion.steps);
    expect(page.shots()).toEqual([copy, { ...far, title: "Renamed" }]);
  });

  it("stays as you set it on the draft when you accept the draft and undo that, and one more Undo takes your change back", async () => {
    const page = await tourPage([far], nearer);
    await page.does(({ showcase }) => showcase.changeShots([set]));
    await page.does(isSaved);
    await page.does(({ motion: now }) => now.accept());
    await page.does(isSaved);
    await page.does(({ history }) => history.undo());
    expect(page.motion().steps).toEqual(motion.steps);
    expect(page.shots()).toEqual([set]);
    await page.does(({ history }) => history.undo());
    expect(page.shots()).toEqual([far]);
  });
});

describe("the tour's own undo step before a change of the motion", () => {
  /** The door shuts while the gripper still moves, and the shot starts with that. */
  const shut: TourShot = { ...follows, step: "shut", at: 4, camera: { start: beside(0.2), end: beside(0.2), follow: "gripper" } };

  it("can still be undone after you nudged a step a few times and undid that", async () => {
    helper.motion = applyChanges(motion, [{ change: "step", step: { ...motion.steps[2]!, start: { with: "near", wait: 0.5 } } as MotionFile["steps"][number] }]);
    const page = await tourPage([shut]);
    await page.does(({ showcase }) => showcase.changeShots([{ ...shut, title: "Renamed" }]));
    await page.does(isSaved);
    const [shots, before] = [page.shots(), page.motion()];
    for (let press = 0; press < 5; press++) {
      const step = page.motion().steps[2]!;
      await page.does(({ motion: now }) => expect(now.change([{ change: "step", step: { ...step, start: nudged(step.start, NUDGE) } }])).toBe(true));
    }
    expect(page.shots()).not.toEqual(shots);
    await page.does(isSaved);
    await page.does(({ history }) => history.undo());
    expect(page.motion()).toEqual(before);
    expect(page.shots()).toEqual(shots);
    await page.does(({ history }) => history.undo());
    expect(page.shots()[0]!.title).toBe("Gripper");
  });
});

describe("the tour while a draft of Kinora's shows that lacks the step of a shot", () => {
  const whole: TourShot = { id: "w", title: "Cell", from: [0, -1, 0], move: "hold", seconds: 3, at: 1 };
  const early: TourShot = { ...far, at: -0.5 };

  it("keeps that step and the shot's place in the file as you change another shot", async () => {
    const page = await tourPage([whole, early], draft);
    await page.does(({ line }) => line.change("w", { title: "The cell" }));
    await vi.waitFor(() => expect(helper.tours?.[0]?.shots?.[0]).toMatchObject({ title: "The cell" }));
    expect(helper.tours![0]!.shots![1]).toEqual(early);
  });
});

describe("a shot split at the playhead", () => {
  /** A camera that goes from 0 to 4 m along X in 4 s. */
  const way: TourShot = { id: "w", title: "Way", from: [0, -1, 0], move: "push", seconds: 4, at: 0, camera: { start: beside(0), end: beside(4) } };
  /** Where the camera looks as the first half ends and as the second starts. */
  async function seam(shot: TourShot) {
    const page = await tourPage([shot]);
    expect(page.looksAt("w", 2)).toBeCloseTo(2);
    await page.does(({ line }) => {
      line.clock.seek(2);
      line.split();
    });
    const [first, second] = page.shots();
    expect(page.shots()).toHaveLength(2);
    return { ends: [page.looksAt(first!.id, 2), page.looksAt(second!.id)], cameras: [first, second].map((half) => dollyOf(half!)) };
  }

  it.each(["push", "hold"] as const)("goes on in the second half from where the first one ends, for a camera with a start and an end whose move was %s", async (move) => {
    // **Hold** in a new shot, then **Set** under its last picture from another view, leaves the move as it is.
    expect((await seam({ ...way, move })).ends).toEqual([expect.closeTo(2), expect.closeTo(2)]);
  });

  it("does so for a camera that follows a thing on its way too, and both halves follow it", async () => {
    const { ends, cameras } = await seam({ ...way, camera: { ...dollyOf(way)!, follow: "gripper" } });
    expect(ends).toEqual([expect.closeTo(2), expect.closeTo(2)]);
    expect(cameras.map((camera) => camera?.follow)).toEqual(["gripper", "gripper"]);
  });

  it("leaves a camera that stands still as it is in both halves", async () => {
    const { cameras } = await seam({ ...way, camera: { start: beside(2), end: beside(2), follow: "gripper" } });
    expect(cameras).toEqual([{ start: beside(2), end: beside(2), follow: "gripper" }, { start: beside(2), end: beside(2), follow: "gripper" }]);
  });
});

describe("the tours of several cycles", () => {
  const [film, reject] = [{ id: "film", shots: [far] }, { id: "bad", name: "Bad parts", cycle: "c2", shots: [] }];

  it("show only those of the open cycle, and a change of one keeps the others", async () => {
    const page = await tourPage([far], undefined, [reject], "c2");
    expect(page.open()).toEqual(reject);
    await page.does(({ showcase }) => showcase.rename("bad", "Scrap"));
    await page.does(isSaved);
    expect(helper.tours).toEqual([film, { ...reject, name: "Scrap" }]);
    await page.does(({ showcase }) => showcase.addEmpty());
    await page.does(isSaved);
    expect(helper.tours).toMatchObject([film, { id: "bad" }, { cycle: "c2", shots: [] }]);
    await page.does(({ history }) => history.undo());
    await page.does(isSaved);
    expect(helper.tours).toEqual([film, { ...reject, name: "Scrap" }]);
  });

  it("give a cycle with none the one made from its motion, and its first change one of its own", async () => {
    const page = await tourPage([far], undefined, [reject], "c3");
    expect(page.open()).toEqual({ id: "c3", cycle: "c3" });
    await page.does(({ showcase }) => showcase.changeLook("caption"));
    await page.does(isSaved);
    expect(helper.tours).toEqual([film, reject, { id: "c3", cycle: "c3", look: "caption" }]);
  });

  it("come back with a deleted cycle, and the next change of another tour keeps them", async () => {
    const page = await tourPage([far], undefined, [reject]);
    await page.isSent([film]);
    await page.does(({ showcase }) => showcase.toursBack("c2", [reject]));
    await page.does(isSaved);
    expect(helper.tours).toEqual([film, reject]);
    await page.does(({ showcase }) => showcase.rename("film", "Whole line"));
    await page.does(isSaved);
    expect(helper.tours).toEqual([{ ...film, name: "Whole line" }, reject]);
  });

  it("go along only with the motion of their own cycle", async () => {
    const page = await tourPage([far], undefined, [{ ...reject, shots: [far] }], "c2");
    await page.does(({ motion }) => motion.change([near(500)]));
    await page.does(isSaved);
    expect(helper.tours![0]).toEqual(film);
    expect(helper.tours![1]!.shots).not.toEqual([far]);
  });
});
