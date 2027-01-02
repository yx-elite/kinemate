import type { ConceptIdea, Suppliers } from "@kinemate/schema";
import { expect, it } from "vitest";
import { crankSlide, swingArm } from "./concept/concept.test-data.ts";
import { checkNeeds, lookOverIdea, measuredOf } from "./concept/index.ts";
import { type Ai, lastSaid } from "./conversation.ts";
import { faultlessMaker, read } from "./maker.test-data.ts";
import { MakeSession } from "./session.ts";

type Turn = { step: string; message: string; use: (tool: string, input: object) => Promise<string>; writes: (sent: string) => void; thinks: (said: string | null) => void; resumed: boolean };
/** A talk whose AI does what `turns` say, one after the other, and whose programs find no fault in any shape. */
async function talk(...turns: ((turn: Turn, session: MakeSession) => Promise<unknown>)[]) {
  const maker = await faultlessMaker();
  const ai: Ai = async ({ tools, onEvent, message, resume }) => {
    const names = tools.map(({ name }) => name);
    const tool = names.includes("draw_idea") ? "draw_idea" : "draw_plan";
    const use = async (name: string, input: object) => (await tools.find((one) => one.name === name)!.run(input as Record<string, unknown>)).text;
    await turns.shift()?.({ step: session.state.step, message, use, writes: (sent) => onEvent?.({ type: "writing", tool, sent }), thinks: (said) => onEvent?.({ type: "thinking", said }), resumed: Boolean(resume) }, session);
    return { end: "done", session: "s", seconds: 1, cost: { tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, usd: 0, usdExact: false } };
  };
  const session = read(await new MakeSession({ maker, ai, save: async () => "rev01", keepMakers: async (suppliers) => void kept.push(suppliers) }).open());
  session.setOptions({ ...session.state.options, suppliers: { air: "auto" } });
  return session;
}
const kept: Suppliers[] = [];
const needs = [
  { id: "load", label: "Load", value: 1, unit: "kg", is: "least" as const, from: "said" as const, measure: "load" as const },
  { id: "lift", label: "Lift", value: 50, unit: "mm", is: "least" as const, from: "guessed" as const, measure: "lift" as const },
];
const first = { machine: "Plate mover", needs, ...swingArm(), best: true };
const second = (): ConceptIdea => ({ ...crankSlide(), best: true });
/** One block for each body a joint moves, and a base on the ground. */
const block = (id: string, on: string, port = "top") => ({ id, name: id, kind: "made" as const, does: "test", colour: "steel" as const, blocks: [{ shape: "box" as const, from: [-10, -10, 0], to: [10, 10, 20] }], ports: [{ name: "foot", at: [0, 0, 0], out: "-z" as const }, { name: "top", at: [0, 0, 20], out: "+z" as const }], places: [{ port: "foot", on: on === "ground" ? on : `${on}.${port}` }] });
const layout = { step: "All", parts: [block("base", "ground"), block("column", "base"), block("arm", "column"), block("plate", "arm")], remove: ["step_1", "step_4", "step_5", "step_6", "step_7", "step_8"], cycle: [{ id: "step_2", joint: "up", to: "lift", time: 1, why: "x" }, { id: "step_3", joint: "round", to: "swing", time: 1, after: "step_2", why: "x" }], finished: true };

it("gives a changed requirement to both ideas, and the page reads every state from there on", async () => {
  const session = await talk(async ({ use }) => (await use("draw_idea", first), await use("draw_idea", { ...swingArm(), id: "other", best: false })));
  await session.say("Move a plate.");
  session.setNeed("load", 10);
  session.setNeed("lift", 70);
  const { ideas, needs } = session.state.concept!;
  for (const idea of ideas) {
    const { mechanism, play } = lookOverIdea(idea);
    expect(mechanism!.bodies.find(({ id }) => id === "plate")!.kg).toBe(10);
    expect(idea.sizes.find(({ name }) => name === "lift")!.value).toBe(70);
    expect(checkNeeds(needs, measuredOf(mechanism!, play!)).map(({ ok }) => ok)).toEqual([true, true]);
  }
  // No part is there yet: the page has to read it all the same, and show the layout.
  const chosen = session.choose("swing_arm", { arm: 260 });
  expect(session.state).toMatchObject({ running: true, step: "layout", chosen: "swing_arm" });
  expect(session.state.plan!.parts).toEqual([]);
  expect(session.state.plan!.sizes.find(({ name }) => name === "arm")!.value).toBe(260);
  // A second press does nothing.
  await session.choose("other");
  expect(session.state.chosen).toBe("swing_arm");
  await chosen;
});

it("draws an idea while it is written, and says what is in the way", async () => {
  const session = await talk(async ({ use, writes, step }, session) => {
    expect(step).toBe("concept");
    const sent = JSON.stringify(first);
    writes(sent.slice(0, sent.indexOf('"id":"table_a"')));
    expect(session.state.concept!.needs).toHaveLength(2);
    expect(session.state.concept!.ideas[0]!.bodies.map(({ id }) => id)).toEqual(["base", "column", "arm"]);
    const low = { ...first, sizes: first.sizes.map((size) => (size.name === "lift" ? { ...size, value: 10 } : size)) };
    const told = await use("draw_idea", low);
    expect(told).toContain("Table B");
    expect(told).toContain('"Lift" must be at least 50 mm, and the programs measured 10');
    const good = await use("draw_idea", { id: "swing_arm", sizes: [first.sizes[1]] });
    expect(good).toContain("Nothing is in the way");
    expect(good).toContain("Is there a second good way");
    expect(await use("draw_idea", second())).toContain("End your turn");
    expect(await use("draw_idea", { ...second(), id: "third" })).toContain("two ideas already");
  });
  await session.say("Move a plate.");
  expect(session.state.stage).toBe("plan");
  expect(session.state.step).toBe("concept");
  // One of them is recommended, never both.
  expect(session.state.concept!.ideas.map(({ id, best }) => [id, best])).toEqual([["swing_arm", false], ["crank_slide", true]]);
  session.setNeed("lift", 40);
  session.setIdea("swing_arm", { arm: 300 });
  session.setIdea("crank_slide", { rod: 1 });
  expect(session.state.concept!.needs[1]).toMatchObject({ value: 40, from: "said" });
  expect(session.state.concept!.ideas[0]!.sizes[0]!.value).toBe(300);
  // A rod that can't close the chain is not taken.
  expect(session.state.concept!.ideas[1]!.sizes[1]!.value).toBe(130);
});

it("gives each step a talk of its own, and goes back to the one before", async () => {
  const heard: string[] = [];
  const hear = (turn: Turn) => heard.push(`${turn.step} ${turn.resumed}`);
  const session = await talk(
    async (turn) => (hear(turn), turn.use("draw_idea", first)),
    async (turn, session) => {
      hear(turn);
      expect(turn.message).toContain("Move a plate.");
      expect(turn.message).toContain("at least 50 mm");
      expect(session.state.plan!.joints.map(({ id }) => id)).toEqual(["up", "round"]);
      const told = await turn.use("draw_plan", { ...layout, cycle: [{ ...layout.cycle[0]!, to: 30 }, layout.cycle[1]!], joints: [{ ...session.state.plan!.joints[0]!, to: 30 }] });
      // The stroke became shorter than the one that was chosen.
      expect(told).toContain('the movement "Lift" of the concept goes 30 now, and 50 in the concept');
      expect(await turn.use("draw_plan", { cycle: layout.cycle, joints: [{ ...session.state.plan!.joints[0]!, to: "lift" }] })).not.toContain("of the concept goes");
    },
    async (turn) => hear(turn),
  );
  await session.say("Move a plate.");
  await session.choose("swing_arm");
  expect(session.state).toMatchObject({ step: "layout", stage: "plan", chosen: "swing_arm", whole: true, error: null });
  expect(session.told().idea!.id).toBe("swing_arm");
  await session.approve();
  expect(heard).toEqual(["concept false", "layout false", "details false"]);
  expect(session.state.layout!.parts).toHaveLength(4);
  session.back("layout");
  expect(session.state).toMatchObject({ step: "layout", whole: true, layout: null, session: null });
  expect(session.state.plan!.parts).toHaveLength(4);
  session.back("concept");
  expect(session.state).toMatchObject({ step: "concept", plan: null, parts: {} });
  expect(session.state.concept!.ideas).toHaveLength(1);
});

it("goes on by itself with Automatic, with the recommended idea", async () => {
  const steps: string[] = [];
  const session = await talk(
    async ({ use }) => (await use("draw_idea", { ...first, best: false }), use("draw_idea", second())),
    async ({ step, message }) => steps.push(step, message),
  );
  await session.say("Move a plate.", [], { ...session.state.options, auto: true });
  expect(steps[0]).toBe("layout");
  expect(steps[1]).toContain("chose Automatic");
  expect(session.state.chosen).toBe("crank_slide");
});

it("says what goes on while she thinks, and which parts she is at", async () => {
  const seen: unknown[] = [];
  const session = await talk(
    async ({ use }) => use("draw_idea", first),
    async ({ use, thinks, writes }, session) => {
      thinks("");
      expect(session.state.thinking).toMatchObject({ about: null });
      const { since } = session.state.thinking!;
      thinks("The **base** comes first. Then the");
      expect(session.state.thinking).toEqual({ since, about: "The base comes first." });
      thinks(null);
      expect(session.state.thinking).toBeNull();
      await use("draw_plan", { ...layout, finished: true });
      await use("working_on", { line: "Seats in the column", parts: ["column"] });
      seen.push(session.state.at);
      await new Promise((resolve) => setTimeout(resolve, 250));
      const sent = JSON.stringify({ step: "Arm", parts: [{ id: "arm", does: "holds the cup" }, { id: "plate", does: "x" }] });
      writes(sent.slice(0, sent.indexOf('"plate"')));
      seen.push(session.state.at);
      thinks("She stops in the middle.");
    },
  );
  await session.say("Move a plate.");
  await session.choose("swing_arm");
  expect(seen).toEqual([["column"], ["arm"]]);
  // Nothing of it stays once she ends.
  expect(session.state).toMatchObject({ thinking: null, at: [], running: false });
});

it("takes the last whole sentence of what she thinks", () => {
  expect(lastSaid("")).toBeNull();
  expect(lastSaid("I am working on")).toBeNull();
  expect(lastSaid("The plate is 12.5 mm thick. Now the holes")).toBe("The plate is 12.5 mm thick.");
  expect(lastSaid("**Checking the seats**\n\nThe bushings need H7. Good.")).toBe("The bushings need H7.");
  expect(lastSaid(`${"long ".repeat(50)}.`)).toBeNull();
});

it("asks once whose cylinders to take, also with Automatic, and keeps the answer", async () => {
  const heard: string[] = [];
  const session = await talk(async ({ message, use }) => (heard.push(message), use("draw_idea", first)), async ({ message }) => heard.push(message));
  session.setOptions({ ...session.state.options, auto: true, suppliers: undefined });
  const done = session.say("Move a plate.");
  await expect.poll(() => session.state.chat.at(-1)?.type).toBe("question");
  const question = session.state.chat.at(-1)!;
  expect(question).toMatchObject({ recommended: ["Festo"], options: ["Festo", "No preference"] });
  expect(heard).toEqual([]);
  session.answer((question as { id: string }).id, "Festo");
  await done;
  expect(heard[0]).toContain("Take cylinders and fittings of Festo.");
  expect(heard[1]).toContain("Take cylinders and fittings of Festo.");
  expect(kept).toEqual([{ air: "Festo" }]);
  expect(session.state.chat.filter(({ type }) => type === "question")).toHaveLength(1);
});
