import { applyChanges, type DrawnBox, dollyOf, EMPTY_MOTION, filmOf, type LookFile, type MotionChange, type MotionFile, onLine, playheadAt, type ShotCamera, timing as timingOf, type TourShot } from "@kinemate/schema";
import type { CameraPose, PreviewHandle } from "@kinemate/viewer";
import { setLocale } from "@kinemate/words";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHistory } from "@/components/model/use-history";
import { useMotion } from "@/components/motion/use-motion";
import { openPage } from "@/testing/open-page";
import { tourSet } from "./tour-set";
import { useCameraLine } from "./use-camera-line";
import { useShowcase } from "./use-showcase";

/** motion.json as the helper holds it, and the tour as the page saved it last. */
const helper: { motion: MotionFile; tour?: LookFile["tour"] } = { motion: undefined as never };
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("sonner", () => ({ toast: { error: (words: string) => expect.fail(words) } }));
vi.mock("@/lib/window-id", () => ({ windowId: () => "window-1" }));
vi.mock("@/lib/api", () => ({
  api: {
    get: async () => helper.motion,
    post: async (_path: string, _shape: unknown, body: { changes?: MotionChange[]; tour?: LookFile["tour"] }) => {
      if (body.changes) return (helper.motion = applyChanges(helper.motion, body.changes));
      helper.tour = body.tour;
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
const stage = { playhead: () => 0, setPlayhead: () => {}, pose: () => pose, shotOf: () => pose, measure: () => null, setGlass: () => {}, steer: () => {} } as unknown as PreviewHandle;
const view = { current: stage };

/** The Motion page with the tour `shots`, in the window that builds. */
async function tourPage(shots: TourShot[]) {
  const tour = { shots };
  const page = await openPage(() => {
    const history = useHistory(true);
    const motion = useMotion("w", "m", undefined, true, history, "Ben");
    const showcase = useShowcase({ view, motion: motion.motion, placement, name: "Cell", saved: tour, lookApi: "look", canEdit: true, history, ready: true, boxes });
    const line = useCameraLine({ view, showcase, on: true, selected: null, clears: 0, look: "", nameOf: (path) => path, waiting: null, leads: false });
    return { history, motion, showcase, line };
  });
  return {
    does: (what: (now: typeof page.now) => unknown) => page.does(() => what(page.now)),
    shots: () => page.now.showcase.own!,
    /** Where the camera of the shot `id` looks along X, `into` seconds after the film got to it, in metres. */
    looksAt(id: string, into = 0) {
      const { motion, own } = { motion: page.now.motion.motion!, own: page.now.showcase.own! };
      const timing = timingOf(motion.steps);
      const line = onLine(own, timing);
      const shot = filmOf(line, timing).shots.find((one) => one.shot.id === id)!;
      const { framesOf } = tourSet({ view, motion, placement, timing, boxes });
      return framesOf([shot.shot])![0]!(into / (shot.end - shot.arrive), playheadAt(shot.line + into, timing.cycle)).target[0];
    },
  };
}

/** A camera 2 m beside the point `x` metres along X, looking at it. */
const beside = (x: number): ShotCamera["start"] => ({ position: [x * 1000, -2000, 1000], target: [x * 1000, 0, 1000] });
/** What **Follow in a new shot** makes of the gripper with the playhead at 7 s, where it stands at 1 m: of no step, so its view is kept as for 0 s. */
const follows: TourShot = { id: "f", title: "Gripper", from: [0, -1, 0], move: "hold", seconds: 3, at: 7, camera: { start: beside(0), end: beside(0), follow: "gripper" } };

beforeEach(() => {
  setLocale("en");
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  Object.assign(helper, { motion, tour: undefined });
});
afterEach(() => vi.unstubAllGlobals());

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
