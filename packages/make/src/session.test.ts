import type { MakePlan, PlanPart } from "@kinemate/schema";
import { describe, expect, it, vi } from "vitest";
import { type Ai, effortsOf } from "./conversation.ts";
import { faultlessMaker, read } from "./maker.test-data.ts";
import { NO_PLAN, withStep } from "./plan-change.ts";
import { smallPlan } from "./plan.test-data.ts";
import { resolvePlan } from "./resolve.ts";
import { MakeSession } from "./session.ts";

/** A talk whose AI calls the tools as `turn` says, and whose programs find no fault. */
async function talk(turn: (use: (tool: string, input: object) => Promise<string>, session: MakeSession, writes: (sent: string) => void) => Promise<void>) {
  const maker = await faultlessMaker();
  const ai: Ai = async ({ tools, onEvent }) => {
    await turn(async (tool, input) => (await tools.find(({ name }) => name === tool)!.run(input as Record<string, unknown>)).text, session, (sent) => onEvent?.({ type: "writing", tool: "draw_plan", sent }));
    return { end: "done", seconds: 1, cost: { tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, usd: 0, usdExact: false } };
  };
  const session = read(new MakeSession({ maker, ai, save: async () => "rev01" }));
  // A machine at its real parts, with no concept: these tests are about its plan.
  session.state = { ...session.state, step: "details" };
  await session.say("A slide.");
  return session;
}

const whole = () => ({ step: "All of it", ...smallPlan(), finished: true });
const probe = { ...smallPlan().parts[3]!, id: "probe_ring", name: "Probe Ring", kind: "product" as const };

it("never shows a part that only helps to plan, and keeps the plan from before", async () => {
  let ports = "";
  const session = await talk(async (use) => {
    expect(await use("draw_plan", { ...whole(), parts: [...smallPlan().parts, probe] })).toContain('"probe_ring" seems to be there only to help you plan');
    await use("draw_plan", whole());
    expect(await use("draw_plan", { parts: [probe], sizes: [{ ...smallPlan().sizes[1]!, value: 70 }] })).toContain("Nothing of this was taken in");
    ports = await use("show_ports", { parts: ["cover"] });
  });
  expect(session.state.plan!.parts.map(({ id }) => id)).toEqual(["base", "cover", "screw", "slide"]);
  expect(session.state.plan!.sizes[1]!.value).toBe(50);
  expect(Object.keys(session.state.parts)).not.toContain("probe_ring");
  expect(ports).toContain("cover#1 in the machine");
});

it("doesn't build a plan that still holds one", async () => {
  const session = await talk((use) => use("draw_plan", whole()).then(() => undefined));
  session.state = { ...session.state, plan: { ...smallPlan(), parts: [...smallPlan().parts, probe] } };
  await session.approve();
  expect(session.state.error).toContain("Probe Ring");
  expect(session.state.stage).toBe("plan");
});

/** The rows of the chat: what Kinora worked out, and whether it is ticked. */
const rows = (session: MakeSession) => {
  const ended = new Set(session.state.chat.flatMap((event) => (event.type === "tool-end" ? [event.id] : [])));
  return session.state.chat.flatMap((event) => (event.type === "tool" ? [[event.words, ended.has(event.id)]] : []));
};

it("keeps what she works out as rows, the running one last", async () => {
  let during: unknown;
  const session = await talk(async (use, session) => {
    await use("working_on", { line: "Choosing the cylinder" });
    await use("working_on", { line: "Stacking the heights" });
    during = rows(session);
    await use("draw_plan", whole());
  });
  expect(during).toEqual([["Choosing the cylinder", true], ["Stacking the heights", false]]);
  expect(rows(session).every(([, ticked]) => ticked)).toBe(true);
});

describe("a plan that comes step by step", () => {
  const { parts, joints, cycle, sums, derived, ...rest } = smallPlan();
  const [base, cover, screw, slide] = parts as [PlanPart, PlanPart, PlanPart, PlanPart];
  const frame = { step: "The base and its cover", ...rest, derived: [], parts: [{ ...base, ports: base.ports!.slice(0, 2) }, { ...cover, ports: cover.ports!.slice(0, 2) }], next: "The slide" };
  const last = { step: "Screws and the cycle", derived, parts: [{ id: "base", ports: base.ports!.slice(2) }, { id: "cover", ports: cover.ports!.slice(2) }, screw], cycle, sums, finished: true };

  it("is drawn with each step, can't be built before it is whole, and ends as the same plan", async () => {
    const seen: [boolean, string[], string[]][] = [];
    const told: string[] = [];
    const session = await talk(async (use, session) => {
      const look = () => seen.push([session.state.whole, session.state.plan!.parts.map(({ id }) => id), session.state.look.map(({ text }) => text)]);
      told.push(await use("draw_plan", frame));
      look();
      // The joint's part comes with a later step: it waits, and is no fault.
      told.push(await use("draw_plan", { step: "What moves", joints }));
      look();
      told.push(await use("draw_plan", { step: "The slide", parts: [slide] }));
      look();
      await use("draw_plan", last);
      look();
    });
    expect(seen).toEqual([
      [false, ["base", "cover"], []],
      [false, ["base", "cover"], []],
      [false, ["base", "cover", "slide"], []],
      [true, ["base", "cover", "slide", "screw"], []],
    ]);
    expect(told[1]).toContain('Waits for a later step:\n1. up: it moves "slide"');
    expect(told.join()).not.toContain("Wrong so far");
    const byId = (plan: MakePlan) => ({ ...plan, parts: [...plan.parts].sort((a, b) => a.id.localeCompare(b.id)) });
    expect(byId(session.state.plan!)).toEqual(byId(smallPlan()));
    // The story plays again to just this plan, and has each step once.
    const { plan: steps } = session.told();
    expect(steps.map(({ line }) => line)).toEqual(["The base and its cover", "What moves", "The slide", "Screws and the cycle"]);
    expect(steps.reduce((plan, { change }) => withStep(plan, change), NO_PLAN)).toEqual(session.state.plan);
  });

  it("shows a part as soon as it is written, and takes it back when the step is refused", async () => {
    const parts = (session: MakeSession) => session.state.plan?.parts.map(({ id }) => id) ?? [];
    await talk(async (use, session, writes) => {
      const sent = JSON.stringify(frame);
      writes(sent.slice(0, sent.indexOf('"id":"cover"')));
      expect(parts(session)).toEqual(["base"]);
      await use("draw_plan", frame);
      expect(parts(session)).toEqual(["base", "cover"]);
      // A part that only helps to plan never shows, not even while it is written.
      const more = { step: "More", parts: [slide, probe] };
      const shows = async (sent: string, ids: string[]) => {
        await new Promise((resolve) => setTimeout(resolve, 250));
        writes(sent);
        expect(parts(session)).toEqual(ids);
      };
      await shows(JSON.stringify(more).slice(0, -1), ["base", "cover"]);
      await shows(JSON.stringify(more).split(',{"id":"probe_ring"')[0]!, ["base", "cover", "slide"]);
      await use("draw_plan", more);
      expect(parts(session)).toEqual(["base", "cover"]);
    });
  });

  it("has the product ready again that had no place for one step", async () => {
    const product = { ...slide, id: "box", name: "Box", kind: "product" as const, places: [{ port: slide.places[0]!.port, on: "slide.top", gap: 30 }] };
    const top = { name: "top", at: [0, 0, 10] as [number, number, number], out: "+z" as const };
    const ready = (session: MakeSession) => session.state.parts.box?.state;
    await talk(async (use, session) => {
      await use("draw_plan", { ...frame, parts: [...frame.parts, { ...slide, ports: [...slide.ports!, top] }, product] });
      expect(ready(session)).toBe("ready");
      await use("draw_plan", { step: "Another slide", remove: ["slide.top"] });
      expect(ready(session)).toBeUndefined();
      await use("draw_plan", { step: "Its top", parts: [{ id: "slide", ports: [top] }] });
      expect(ready(session)).toBe("ready");
    });
  });

  it("tells Kinora at once what is wrong whatever comes, and the engineer nothing yet", async () => {
    let told = "";
    const session = await talk(async (use, session) => {
      const narrow = { ...base, ports: [...base.ports!.slice(0, 2), { ...base.ports![2]!, name: "near", at: [39, 0, 20] as [number, number, number], grid: undefined }] };
      told = await use("draw_plan", { ...frame, parts: [narrow, cover] });
      expect(session.state.look).toEqual([]);
      session.stop();
    });
    expect(told).toContain('the hole of port "near" breaks out of the part\'s side');
    expect(session.state.whole).toBe(false);
    await session.approve();
    expect(session.state.error).toContain("not finished");
    expect(session.state.stage).toBe("plan");
  });

  it("is looked over as a whole when she ends without saying that it is finished", async () => {
    const session = await talk(async (use) => {
      await use("draw_plan", frame);
      await use("draw_plan", { step: "What moves", joints });
    });
    expect(session.state.whole).toBe(true);
    expect(session.state.look.map(({ text }) => text).join()).toContain('it moves "slide"');
  });
});

it("gives a group of screws another head without Kinora, and says no to one that can't work", async () => {
  const plate = (id: string, high: number, on: string): PlanPart => ({ id, name: id, kind: "made", does: "Is there.", material: "EN AW-6082 T6", colour: "aluminium", blocks: [{ shape: "box", from: [-60, -40, 0], to: [60, 40, high] }], ports: [{ name: "under", at: [0, 0, 0], out: "-z" }, { name: "top", at: [0, 0, high], out: "+z" }], places: [{ port: "under", on }] });
  const session = await talk(async (use) => void (await use("draw_plan", { ...NO_PLAN, name: "Cover", purpose: "Covers the base.", sizes: smallPlan().sizes, step: "All of it", parts: [plate("base", 25, "ground"), plate("cover", 6, "base.top")], screws: [{ id: "cover_screws", thread: "M6", through: "cover", into: "base", n: 4 }], finished: true })));
  const machine = () => resolvePlan(session.state.plan!).machine!;
  const heads = () => machine().fastened.map(({ head, joins }) => [head, ...joins]);
  expect(heads()).toEqual([["socket", "cover", "base"]]);
  await session.setHead("cover_screws", "button");
  expect([heads(), session.state.error]).toEqual([[["button", "cover", "base"]], null]);
  expect(machine().parts.map(({ id }) => id).filter((id) => /screw|washer/.test(id))).toEqual(["button_screw_m6_20", "washer_m6", "spring_washer_m6"]);
  session.state = { ...session.state, plan: { ...session.state.plan!, parts: session.state.plan!.parts.map((part) => (part.id === "cover" ? plate("cover", 3, "base.top") : part)) } };
  await session.setHead("cover_screws", "countersunk");
  expect(session.state.error).toContain("countersunk head");
  expect(session.state.plan!.screws![0]!.head).toBe("button");
});

describe("what Kinora says while she mends the built machine", () => {
  const clash = { check: "clashes" as const, about: "base", text: "two parts stand in each other" };
  const last = (session: MakeSession) => session.state.chat.flatMap((event) => (event.type === "text" ? [event.text] : [])).at(-1);
  /** A finished plan whose checks find `rounds`, one after the other, and whose AI says a guess each time it mends. */
  async function mends(...rounds: (typeof clash)[][]) {
    const session = await talk(async (use, session) => {
      if (session.state.plan) session["heard"]({ type: "text", text: "I couldn't see the cause, so look at that spot." });
      await use("draw_plan", whole());
    });
    Object.assign(session, { drawBought: async () => {}, buildParts: async () => {}, finish: async () => {}, checkBuilt: async () => rounds.shift() ?? [] });
    await session["buildAll"]();
    return session;
  }

  it("is not the last word once nothing is left: the program says how it ended", async () => {
    expect(last(await mends([clash]))).toBe("1 fault found by the last check is mended.");
  });

  it("is told while something is left", async () => {
    expect(last(await mends([clash], [clash], [clash], [clash]))).toBe("I couldn't see the cause, so look at that spot.");
  });

  it("is heard again after a turn that was stopped", async () => {
    const session = await mends([clash]);
    session["unsure"] = [];
    Object.assign(session, { checkBuilt: () => Promise.reject(new Error("stopped")) });
    await expect(session["buildAll"]()).rejects.toThrow("stopped");
    session["heard"]({ type: "text", text: "Hello." });
    expect(last(session)).toBe("Hello.");
  });
});

it("builds by itself when a size is good again that could not be built, and never a plan nobody built", async () => {
  const session = await talk((use) => use("draw_plan", whole()).then(() => undefined));
  const ends = ["plan", "done"] as const;
  const built: string[] = [];
  Object.assign(session, { buildShapes: async () => void built.push((session.state = { ...session.state, stage: ends[built.length]! }).stage) });
  const { name, value } = session.state.plan!.sizes[1]!;
  await session.setSizes({ [name]: value + 1 });
  expect(built).toEqual([]);
  session.state = { ...session.state, stage: "done" };
  await session.setSizes({ [name]: value + 2 });
  await session.setSizes({ [name]: value });
  expect(built).toEqual(["plan", "done"]);
});

it("shows the shapes of the newest change alone, and drops the older one's", async () => {
  const session = await talk((use) => use("draw_plan", whole()).then(() => undefined));
  const { name, value } = session.state.plan!.sizes[1]!;
  const begun: number[] = [];
  const dropped = vi.fn();
  session["needs"].maker.drop = dropped;
  // The first change is still at its shapes until a newer one stops it.
  Object.assign(session, {
    catchUp: () => {},
    buildShapes: async (plan: MakePlan) => {
      begun.push(plan.sizes[1]!.value);
      if (begun.length === 1) await new Promise<void>((over) => dropped.mockImplementation(over));
      if (!session["stopper"].signal.aborted) session["change"]({ stage: "done", behind: "making" });
    },
  });
  session.state = { ...session.state, stage: "done" };
  const first = session.setSizes({ [name]: value + 1 });
  await vi.waitFor(() => expect(begun).toEqual([value + 1]));
  await session.setSizes({ [name]: value + 2 });
  await first;
  expect(begun).toEqual([value + 1, value + 2]);
  expect(session.state).toMatchObject({ stage: "done", behind: "making", running: false, designed: { [name]: value } });
  await session.setSizes(session.state.designed);
  expect(session.state.designed).toEqual({});
});

it("thinks as hard as usual in every step, and one less for the easier ones only above that", () => {
  expect(effortsOf()).toEqual({ most: "medium", rest: "medium" });
  expect(effortsOf("high")).toEqual({ most: "high", rest: "medium" });
  expect(effortsOf("low")).toEqual({ most: "low", rest: "low" });
});
