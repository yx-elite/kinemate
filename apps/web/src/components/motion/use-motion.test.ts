import { applyChanges, mergeProposal, type MotionChange, type MotionFile, motionStamp, type MotionStep, type ProposalListed } from "@kinemate/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHistory } from "@/components/model/use-history";
import { type MotionBody, savedTo } from "@/testing/motion-file";
import { aTurn, openPage } from "@/testing/open-page";
import type { MadeMotion } from "./kinora-act";
import { useMotion } from "./use-motion";

/** motion.json as the helper holds it, whether its disk takes no save now, what a save waits for before the helper answers, and what a closing window sent last. */
const helper: { file: MotionFile; diskFull: boolean; answers?: Promise<void>; last: MotionBody[] } = { file: undefined as never, diskFull: false, last: [] };
const said: string[] = [];
vi.mock("sonner", () => ({ toast: { error: (words: string) => said.push(words) } }));
vi.mock("@/lib/window-id", () => ({ windowId: () => "window-1" }));
vi.mock("@/lib/api", () => ({
  api: {
    get: async () => (await aTurn(), helper.file),
    postLast: async (_path: string, body: string) => void helper.last.push(JSON.parse(body)),
    post: async (path: string, _shape: unknown, body: MotionBody) => {
      await aTurn();
      await helper.answers;
      const { file, answer } = savedTo(helper.file, path, body, (was, id) => mergeProposal(was, id, draft.proposal));
      if (helper.diskFull) throw new Error("The disk is full.");
      helper.file = file as MotionFile;
      return answer;
    },
  },
}));

const step = (id: string, group: string, more: Partial<MotionStep> = {}) => ({ id, do: "move", group, to: 25, profile: "smooth", start: { first: true }, time: 1, by: "kinora", ...more }) as MotionStep;
const group = (id: string) => ({ id, name: id, kind: "slide" as const, parts: [`Line/${id}`], axis: [0, 0, 1] as [number, number, number], travel: 25, modelledAt: 0, evidence: "seen", sure: "high" as const });

/** What Kinora proposes: the lift's step takes 9 s. */
const draft = { id: "p001", at: "2026-12-01T08:00:00.000Z", proposal: { belts: [], groups: [group("stop"), group("lift")], stations: [], cycle: [step("s1", "stop"), step("s2", "lift", { time: 9 })] } } as unknown as ProposalListed;

const times = () => helper.file.steps.map(({ time }) => time);
const saved = (id: string) => helper.file.steps.find((found) => found.id === id)!;
/** The step `id` of the file, with another time. */
const timed = (id: string, time: number): MotionChange => ({ change: "step", step: { ...saved(id), time } });

/** The Motion page, open in one window of Ben's. */
async function motionPage(newest?: ProposalListed) {
  const sent = { canEdit: true };
  const proposals = newest ? [newest] : [];
  const page = await openPage(() => {
    const history = useHistory(sent.canEdit);
    return { history, motion: useMotion("w", "m", proposals, sent.canEdit, history, { you: "Ben" }) };
  });
  /** What you do comes a while after what you did before, so it is a step of its own. */
  const later = (what: () => unknown) => {
    vi.advanceTimersByTime(10_000);
    return page.does(what);
  };
  return {
    history: () => page.now.history,
    motion: () => page.now.motion,
    does: page.does,
    setTime: (id: string, time: number) => later(() => page.now.motion.change([{ change: "step", step: { ...page.now.motion.saved!.steps.find((found) => found.id === id)!, time } }])),
    undo: () => later(() => page.now.history.undo()),
    redo: () => later(() => page.now.history.redo()),
    /** Building starts or stops here. */
    async builds(on: boolean) {
      sent.canEdit = on;
      await page.draws();
    },
    /** The tab comes back, so the page reads the file again. */
    shows: () => page.does(() => document.dispatchEvent(new Event("visibilitychange"))),
  };
}
type Page = Awaited<ReturnType<typeof motionPage>>;

/** A teammate, or another window of yours, sets the lift's time to 7 s while this window doesn't build. */
async function teammateBuilds(page: Page) {
  await page.builds(false);
  helper.file = applyChanges(helper.file, [timed("s2", 7)]);
  await page.builds(true);
}

/** Kinora sets the time of the step `id` in the helper. The page has yet to hear of what it gives. */
function kinoraSets(id: string, time: number): MadeMotion {
  const before = saved(id);
  helper.file = applyChanges(helper.file, [timed(id, time)]);
  return { steps: [{ id, before, after: saved(id) }], groups: [] };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  said.length = 0;
  Object.assign(helper, { file: { format: 1, belts: [], groups: [group("stop"), group("lift")], stations: [], steps: [step("s1", "stop"), step("s2", "lift")] }, diskFull: false, answers: undefined, last: [] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Undo and Redo after someone else built", () => {
  it("keep what they changed, and take back only what you change after it", async () => {
    const page = await motionPage();
    await page.setTime("s1", 2);
    await teammateBuilds(page);
    await page.undo();
    expect(times()).toEqual([2, 7]);
    expect(page.history().canUndo).toBe(false);

    await page.setTime("s1", 3);
    await page.undo();
    expect(times()).toEqual([2, 7]);
    expect(page.history().canUndo).toBe(false);
    await page.redo();
    expect(times()).toEqual([3, 7]);
    expect(said).toEqual([]);
  });

  it("don't bring back what you had undone before they built", async () => {
    const page = await motionPage();
    await page.setTime("s1", 2);
    await page.undo();
    await teammateBuilds(page);
    await page.redo();
    expect(times()).toEqual([1, 7]);
    expect(page.history().canRedo).toBe(false);
  });
});

describe("Undo and Redo when only you build", () => {
  it("go on after you stopped and started again", async () => {
    const page = await motionPage();
    await page.setTime("s1", 2);
    await page.setTime("s2", 3);
    await page.builds(false);
    await page.builds(true);
    await page.undo();
    await page.undo();
    expect(times()).toEqual([1, 1]);
    await page.redo();
    expect(times()).toEqual([2, 1]);
  });

  it("pass over a change that was not saved", async () => {
    const page = await motionPage();
    await page.setTime("s1", 2);
    helper.diskFull = true;
    await page.setTime("s1", 3);
    helper.diskFull = false;
    expect(page.motion().saved).toEqual(helper.file);
    await page.undo();
    expect(times()).toEqual([1, 1]);
  });

  it("can be pressed again after one was not saved", async () => {
    const page = await motionPage();
    await page.setTime("s1", 2);
    await page.setTime("s2", 3);
    helper.diskFull = true;
    await page.undo();
    helper.diskFull = false;
    await page.undo();
    expect(times()).toEqual([2, 1]);
    helper.diskFull = true;
    await page.redo();
    helper.diskFull = false;
    await page.redo();
    expect(times()).toEqual([2, 3]);
  });
});

describe("Undo of Kinora's change", () => {
  it.each(["before", "after"])("doesn't bring back an edit of yours that was refused, when the page hears of Kinora's change %s that", async (when) => {
    const page = await motionPage();
    await page.setTime("s1", 2);
    const made = kinoraSets("s2", 5);
    const hears = () => page.does(() => void page.motion().took({ made }));
    let answer = () => {};
    helper.answers = new Promise((resolve) => (answer = resolve));
    await page.setTime("s1", 9);
    if (when === "before") await hears();
    await page.does(answer);
    if (when === "after") await hears();
    expect(said).toEqual(["The motion changed elsewhere."]);
    expect(page.motion().saved).toEqual(helper.file);

    await page.undo();
    expect(times()).toEqual([2, 1]);
    await page.undo();
    expect(times()).toEqual([1, 1]);
    expect(page.history().canUndo).toBe(false);
  });

  it("takes it back when the page read the file before it heard of the change", async () => {
    const page = await motionPage();
    const made = kinoraSets("s2", 5);
    await page.shows();
    await page.does(() => page.motion().took({ made }));
    await page.undo();
    expect(times()).toEqual([1, 1]);
    await page.redo();
    expect(times()).toEqual([1, 5]);
  });

  it("goes on past it to your own change, also when the page heard of two at once", async () => {
    const page = await motionPage();
    await page.setTime("s1", 2);
    const both = [kinoraSets("s1", 4), kinoraSets("s2", 5)];
    await page.does(() => both.map((made) => void page.motion().took({ made })));
    for (const left of [[4, 1], [2, 1], [1, 1]]) {
      await page.undo();
      expect(times()).toEqual(left);
    }
  });
});

describe("a window that closes", () => {
  it("sends the changes that wait for the save on its way, as one change on top of it", async () => {
    const page = await motionPage();
    let answer = () => {};
    helper.answers = new Promise((resolve) => (answer = resolve));
    const closes = () => page.does(() => window.dispatchEvent(new Event("pagehide")));
    await page.setTime("s1", 2);
    // The one on its way needs nothing more.
    await closes();
    expect(helper.last).toEqual([]);
    await page.setTime("s2", 5);
    await page.setTime("s1", 3);
    await closes();
    await page.does(() => answer());
    helper.file = applyChanges(helper.file, [timed("s1", 2), timed("s2", 1)]);
    expect(helper.last).toMatchObject([{ window: "window-1", changes: [], cycles: [{ cycle: "c1", on: motionStamp(helper.file) }] }]);
    helper.file = savedTo(helper.file, "m/cycles", helper.last[0]!).file as MotionFile;
    expect(times()).toEqual([3, 5]);
    // Nothing waits any more.
    await closes();
    expect(helper.last).toHaveLength(1);
  });
});

describe("approving a row", () => {
  it("keeps who approved a step before you, and when", async () => {
    const approved = { by: "Ana", at: "2026-12-01T08:00:00.000Z" };
    helper.file = applyChanges(helper.file, [{ change: "step", step: { ...saved("s1"), approved } }]);
    const page = await motionPage();
    await page.does(() => page.motion().approve(["s1", "s2"], true));
    expect(saved("s2").approved?.by).toBe("Ben");
    expect(saved("s1").approved).toEqual(approved);

    // Undo takes back your approval, not Ana's.
    await page.undo();
    expect(helper.file.steps.map((found) => found.approved)).toEqual([approved, undefined]);
  });

  it("goes on top of Accept all while that is still being saved, so no click is lost", async () => {
    const page = await motionPage(draft);
    let answer = () => {};
    helper.answers = new Promise((resolve) => (answer = resolve));
    await page.does(() => page.motion().accept());
    await page.does(() => page.motion().approve(["s1"], true));
    await page.does(() => page.motion().approve(["s2"], true));
    await page.does(() => answer());
    expect(said).toEqual([]);
    expect(helper.file.steps.map(({ time, approved }) => [time, approved?.by])).toEqual([
      [1, "Ben"],
      [9, "Ben"],
    ]);
  });

  it("is refused along with Accept all, and the draft shows again", async () => {
    const page = await motionPage(draft);
    let answer = () => {};
    helper.answers = new Promise((resolve) => (answer = resolve));
    helper.diskFull = true;
    await page.does(() => page.motion().accept());
    await page.does(() => page.motion().approve(["s2"], true));
    await page.does(() => answer());
    expect(said[0]).toBe("The disk is full.");
    expect(page.motion().draft).toBe(true);
    expect(helper.file.steps.map(({ approved }) => approved)).toEqual([undefined, undefined]);
  });
});
