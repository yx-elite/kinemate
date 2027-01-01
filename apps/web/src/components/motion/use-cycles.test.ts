import { applyChanges, type CyclesFile, cycleOf, cyclesOf, type MotionStep, putCycle, type SavedMotion, type Tours } from "@kinemate/schema";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useHistory } from "@/components/model/use-history";
import { type MotionBody, savedTo } from "@/testing/motion-file";
import { aTurn, openPage } from "@/testing/open-page";
import { useCycles } from "./use-cycles";
import { useMotion } from "./use-motion";

/** motion.json as the helper holds it, what it was sent about the list of cycles, why it takes no change of that now, what a save waits for, and what a closing window sent last. */
const helper: { file: SavedMotion; lists: unknown[][]; refuses?: string; answers?: Promise<void>; last: MotionBody[] } = { file: undefined as never, lists: [], last: [] };
const said: string[] = [];
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/window-id", () => ({ windowId: () => "window-1" }));
vi.mock("sonner", () => ({ toast: { error: (words: string) => said.push(words) } }));
vi.mock("@/lib/api", () => ({
  api: {
    postLast: async (_path: string, body: string) => void helper.last.push(JSON.parse(body)),
    post: async (path: string, _shape: unknown, body: MotionBody) => {
      await helper.answers;
      await aTurn();
      const saved = savedTo(helper.file, path, body);
      if (path.endsWith("/cycles") && body.changes.length > 0) {
        if (helper.refuses) throw new Error(helper.refuses);
        helper.lists.push(body.changes);
      }
      helper.file = saved.file;
      return saved.answer;
    },
    get: async () => (await aTurn(), helper.file),
  },
}));

const step = (id: string, group: string, time = 1) => ({ id, do: "move", group, to: 25, profile: "smooth", start: { first: true }, time, by: "kinora" }) as MotionStep;
const group = (id: string) => ({ id, name: id, kind: "slide" as const, parts: [`Line/${id}`], axis: [0, 0, 1] as [number, number, number], travel: 25, modelledAt: 0, evidence: "seen", sure: "high" as const });
const shared = { belts: [], groups: [group("stop"), group("lift")], stations: [] };
const one = (): SavedMotion => ({ format: 1, ...shared, fromProposal: "p001", steps: [step("s1", "stop"), step("s2", "lift")], target: 9 });
const three = (): CyclesFile => ({
  format: 2,
  ...shared,
  cycles: [
    { id: "c1", name: "Normal", steps: [step("s1", "stop")] },
    { id: "c2", name: "Reject", steps: [step("s1", "lift", 2)], target: 30 },
    { id: "c3", steps: [step("s1", "stop", 3), step("s2", "lift", 3)] },
  ],
});
const TOURS = [{ id: "t2", cycle: "c2", name: "Reject tour" }] as unknown as Tours;
/** The tours as the page has them. */
let tours = TOURS;

/** The Motion page of a module with `file`. */
async function motionPage(file: SavedMotion) {
  helper.file = file;
  let open: string | undefined;
  const choose = (cycle: string) => (open = cycle);
  const page = await openPage(() => {
    const history = useHistory(true);
    const motion = useMotion("w", "m", [], true, history, { cycle: open, onOpen: choose, toursOf: (cycle) => tours.filter((tour) => tour.cycle === cycle), onToursBack: (_cycle, back) => (tours = back) });
    return { history, motion, cycles: useCycles(motion, choose) };
  });
  /** What you do comes a while after what you did before, so it is a step of its own. Then the page draws again, as the address changed. */
  const later = async (what: () => unknown) => {
    vi.advanceTimersByTime(10_000);
    await page.does(what);
    await page.draws();
  };
  return {
    later,
    cycles: () => page.now.cycles,
    motion: () => page.now.motion,
    names: () => page.now.cycles.all.map(({ name }) => name),
    open: () => page.now.motion.open,
    setTime: (time: number) => later(() => page.now.motion.change([{ change: "step", step: { ...page.now.motion.saved!.steps[0]!, time } }])),
    undo: () => later(() => page.now.history.undo()),
    redo: () => later(() => page.now.history.redo()),
  };
}
/** The cycle `id` of the file as its text has it. */
const textOf = (id: string) => JSON.stringify(cyclesOf(helper.file).find((cycle) => cycle.id === id));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  said.length = 0;
  tours = TOURS;
  Object.assign(helper, { lists: [], refuses: undefined, answers: undefined, last: [] });
});
afterEach(() => {
  vi.useRealTimers();
});

it("adds a copy of the cycle and opens it, names the first one too, and Undo leaves the file as it was", async () => {
  const before = one();
  const page = await motionPage(before);
  await page.later(() => page.cycles().addCopy("c1"));
  expect(page.names()).toEqual(["Cycle 1", "Cycle 2"]);
  const [first, copy] = cyclesOf(helper.file);
  expect(page.open()).toBe(copy!.id);
  expect(page.cycles().naming).toBe(copy!.id);
  // The proposal stays with the cycle it was accepted in, and the steps and the target are in both.
  expect(first).toMatchObject({ name: "Cycle 1", fromProposal: "p001", target: 9 });
  expect(copy).toEqual({ id: copy!.id, name: "Cycle 2", steps: first!.steps, target: 9 });

  await page.undo();
  expect(helper.file).toEqual(before);
  expect(page.open()).toBe("c1");
  await page.redo();
  expect(cyclesOf(helper.file)).toEqual([first, copy]);
  expect(page.open()).toBe(copy!.id);
  expect(said).toEqual([]);
});

it("names a new cycle after none that is there, and a copy after its own", async () => {
  const page = await motionPage(three());
  expect(page.names()).toEqual(["Normal", "Reject", "Cycle 3"]);
  await page.later(() => page.cycles().addEmpty());
  await page.later(() => page.cycles().addCopy("c2"));
  await page.later(() => page.cycles().addCopy("c2"));
  expect(page.names()).toEqual(["Normal", "Reject", "Cycle 3", "Cycle 4", "Reject 2", "Reject 3"]);
  // One without a name keeps the one it showed, wherever it goes.
  await page.later(() => page.cycles().place("c3", 0));
  expect(page.names()[0]).toBe("Cycle 3");
});

it("changes only the open cycle, and Undo and Redo open the one they change", async () => {
  const page = await motionPage(three());
  const [first, last] = [textOf("c1"), textOf("c3")];
  await page.later(() => page.cycles().choose("c2"));
  await page.setTime(7);
  expect(cycleOf(helper.file, "c2")!.steps[0]!.time).toBe(7);
  await page.later(() => page.cycles().choose("c3"));
  await page.undo();
  expect(page.open()).toBe("c2");
  expect(helper.file).toEqual(three());
  await page.later(() => page.cycles().choose("c1"));
  await page.redo();
  expect(page.open()).toBe("c2");
  expect([textOf("c1"), textOf("c3")]).toEqual([first, last]);
});

it("deletes the open cycle, shows the main one, and Undo brings it back in its place with its tours", async () => {
  const page = await motionPage(three());
  await page.later(() => page.cycles().choose("c2"));
  await page.later(() => page.cycles().remove("c2"));
  expect(page.names()).toEqual(["Normal", "Cycle 2"]);
  expect(page.open()).toBe("c1");
  const comesBack = async () => {
    await page.undo();
    expect(helper.file).toEqual(three());
    expect(helper.lists.at(-1)).toEqual([{ change: "add", cycle: three().cycles[1], at: 1, tours: TOURS }]);
    expect(page.open()).toBe("c2");
    // The page has them too, or its next change of a tour would save over them.
    expect(tours).toEqual(TOURS);
  };
  await comesBack();
  // The same when the page was read again while the cycle was gone, and knows its tours no more.
  await page.redo();
  tours = [];
  await comesBack();
});

it("gives the cycles a new order and a new main one, as one step of undo each", async () => {
  const page = await motionPage(three());
  await page.later(() => page.cycles().place("c3", 0));
  // You still see the cycle you saw, though another is the main one now.
  expect(page.open()).toBe("c1");
  await page.later(() => page.cycles().rename("c3", "Cleaning"));
  await page.later(() => page.cycles().place("c1", 2));
  expect(page.names()).toEqual(["Cleaning", "Reject", "Normal"]);
  for (let step = 0; step < 3; step++) await page.undo();
  expect(helper.file).toEqual(three());
});

it("puts the list back and says why when the helper refuses it, such as while Kinora works on the cycle", async () => {
  const page = await motionPage(three());
  helper.refuses = "Kinora works on this cycle.";
  await page.later(() => page.cycles().remove("c2"));
  expect(said).toEqual(["Kinora works on this cycle."]);
  expect(page.names()).toEqual(["Normal", "Reject", "Cycle 3"]);
  expect(helper.file).toEqual(three());
});

it("takes Kinora's change to another cycle than the one that is open, and Undo opens that one", async () => {
  const page = await motionPage(three());
  const before = cycleOf(helper.file, "c2")!.steps[0]!;
  const after = { ...before, time: 8 };
  helper.file = putCycle(helper.file, "c2", applyChanges(cycleOf(helper.file, "c2")!, [{ change: "step", step: after }]));
  await page.later(() => page.motion().took({ made: { steps: [{ id: "s1", before, after }], groups: [] }, cycle: "c2" }));
  expect(page.open()).toBe("c1");
  expect(page.motion().whole).toEqual(helper.file);
  await page.undo();
  expect(page.open()).toBe("c2");
  expect(helper.file).toEqual(three());
});

it("sends all that waits as a window closes: a new name and the steps of two cycles, on top of the save on its way", async () => {
  const page = await motionPage(three());
  let answer = () => {};
  helper.answers = new Promise((resolve) => (answer = resolve));
  await page.setTime(2);
  const landed = page.motion().whole!;
  await page.later(() => page.cycles().choose("c2"));
  await page.setTime(5);
  await page.later(() => page.cycles().rename("c3", "Cleaning"));
  await page.later(() => page.cycles().choose("c1"));
  await page.setTime(3);
  const shown = page.motion().whole;
  await page.later(() => window.dispatchEvent(new Event("pagehide")));
  expect(helper.last).toHaveLength(1);
  // The save on its way lands, and then the last one of the closed window.
  expect(savedTo(landed, "m/cycles", helper.last[0]!).file).toEqual(shown);
  await page.later(answer);
  expect(helper.file).toEqual(shown);
});
