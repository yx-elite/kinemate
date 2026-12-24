import { applyChanges, type MotionChange, type MotionFile, motionStamp, type MotionStep } from "@kinemate/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHistory } from "@/components/model/use-history";
import { aTurn, openPage } from "@/testing/open-page";
import { useMotion } from "./use-motion";

/** motion.json as the helper holds it, whether its disk takes no save now, and what a save waits for before the helper answers. */
const helper: { file: MotionFile; diskFull: boolean; answers?: Promise<void> } = { file: undefined as never, diskFull: false };
const said: string[] = [];
vi.mock("sonner", () => ({ toast: { error: (words: string) => said.push(words) } }));
vi.mock("@/lib/window-id", () => ({ windowId: () => "window-1" }));
vi.mock("@/lib/api", () => ({
  api: {
    get: async () => (await aTurn(), helper.file),
    post: async (_path: string, _shape: unknown, body: { on: string; changes: MotionChange[] }) => {
      await aTurn();
      await helper.answers;
      if (body.on !== motionStamp(helper.file)) throw new Error("The motion changed elsewhere.");
      if (helper.diskFull) throw new Error("The disk is full.");
      return (helper.file = applyChanges(helper.file, body.changes));
    },
  },
}));

const step = (id: string, group: string, more: Partial<MotionStep> = {}) => ({ id, do: "move", group, to: 25, profile: "smooth", start: { first: true }, time: 1, by: "kinora", ...more }) as MotionStep;
const group = (id: string) => ({ id, name: id, kind: "slide" as const, parts: [`Line/${id}`], axis: [0, 0, 1] as [number, number, number], travel: 25, modelledAt: 0, evidence: "seen", sure: "high" as const });

const saved = (id: string) => helper.file.steps.find((found) => found.id === id)!;
/** The Motion page, open in one window of Ben's. */
async function motionPage() {
  const sent = { canEdit: true };
  const page = await openPage(() => {
    const history = useHistory(sent.canEdit);
    return { history, motion: useMotion("w", "m", undefined, sent.canEdit, history, "Ben") };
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
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  said.length = 0;
  Object.assign(helper, { file: { format: 1, belts: [], groups: [group("stop"), group("lift")], stations: [], steps: [step("s1", "stop"), step("s2", "lift")] }, diskFull: false, answers: undefined });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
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
});
