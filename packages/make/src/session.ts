import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import type { Making, MakingTool, Picture } from "@kinemate/ai";
import { type ConceptIdea, MadeFile, MakeFile, type MakePlan, type MakePlanChange, MakePlanChangeShape, type MakeState, type MakeStep, type MakeStory, type PartProgress, PlanPart, PlanPort, type RunEffort, StoryFile, type Suppliers } from "@kinemate/schema";
import { say, t, told } from "@kinemate/words";
import { z } from "zod";
import { mechanismOf, needWords, planOf } from "./concept/index.ts";
import { ConceptSession } from "./concept-session.ts";
import { type Ai, effortsOf, NO_QUESTIONS, NO_TALK } from "./conversation.ts";
import { drawn, screwGroups } from "./groups.ts";
import { DesignFiles } from "./files.ts";
import { BUILDER, partWords, stepWords } from "./kinora/words.ts";
import { type Check, CHECKS, type Fault, foundIn, lookOverBlocks, lookOverNeeds, lookOverPlan, lookOverSoFar, lookOverWelds } from "./look-over.ts";
import { type Built, type DrawingKind, type Maker, MakerError } from "./maker.ts";
import { changePlan, NO_PLAN, stepOf } from "./plan-change.ts";
import { helperParts } from "./plan-words.ts";
import { type PortsAsked, portWords } from "./port-words.ts";
import { readPlan } from "./read-plan.ts";
import { readSoFar } from "./so-far.ts";
import { withKnownSources } from "./sources.ts";
import { listed, Told } from "./told.ts";
import { type Part, type Problem, type Resolved, resolvePlan, resolveSoFar } from "./resolve.ts";
import type { Head } from "./stock-screws.ts";
import { askedKind, makerIn, makerWords, SUPPLIES } from "./suppliers.ts";
import { swapped } from "./swap.ts";

export { Maker } from "./maker.ts";

export type { Ai } from "./conversation.ts";
export type Finished = { machine: Resolved; names: Map<string, string>; /** The STEP file, to read. */ step: Readable };
type Needs = {
  maker: Maker;
  ai: Ai;
  /** Saves the finished machine as the module's next STEP revision, and gives that revision. `signal` ends it: a newer machine comes. */
  save: (finished: Finished, signal: AbortSignal) => Promise<string>;
  /** How hard she thinks. The machine's parts get the most care. */
  efforts?: Record<MakeStep | "part", RunEffort>;
  /** Keeps the makers the engineer chose, for the next machine. */
  keepMakers?: (suppliers: Suppliers) => Promise<unknown>;
  /** Off: she writes every made part herself, to compare. */
  kit?: boolean;
};

/** How often Kinora may hand in one plan, and one part, before the rest goes to the engineer. */
const MOST = { plan: 9, part: 4, mend: 3 };

const EMPTY: MakeState = { ...NO_TALK, stage: "start", step: "concept", concept: null, chosen: null, layout: null, plan: null, whole: true, built: false, parts: {}, behind: null, designed: {}, at: [], checks: [] };
const WAITING: PartProgress = { state: "waiting", tries: 0, fault: null, mark: null, size: null, mass: null, seconds: 0, tokens: 0, drawing: false, by: null };
/** How often the page looks at what she writes, in ms. */
const LOOKS_MS = 200;
/** What she hears when she says what she works out: she thinks for minutes at once if nothing stops her, and the engineer sees nothing new. */
export const FIRST_STEP = "Decide only this, in a few lines. Then draw the frame with draw_plan: rough sizes will do, since you can change each with one line later.";
export const NEXT_STEP = "Work out only this, and decide. Then draw it with draw_plan.";
/** What a program says about the plan, as a sentence for a person. */
const sentence = (text: string) => `${text[0]!.toUpperCase()}${text.slice(1)}${/[.?!]$/.test(text) ? "" : "."}`;
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

/** Kinora makes one machine: how it works, its blocks, its real parts and the checks. Everything she did stands in `state`, and its files in the maker's folder. */
export class MakeSession extends ConceptSession {
  private readonly needs: Needs;
  private readonly files: DesignFiles;
  /** What each finished part was made from: its key, and Kinora's program for a made one. */
  private made: Record<string, { key: string; code?: string }> = {};
  /** The plan as Kinemate took it in last. The page is a little ahead of it while she writes the next step. */
  private taken: Pick<MakeState, "plan" | "whole"> = { plan: null, whole: true };
  private ahead = { upTo: 0, looked: -Infinity };
  /** How the machine came to be, to play again. */
  private story: MakeStory = { idea: null, plan: [], parts: [] };
  private tally = new Map<Check, { found: Set<string>; left: number }>();
  /** Where the shapes of the plan stand that was looked over last. */
  private folderOf: (id: string) => string = (id) => this.needs.maker.partFolder(id);

  constructor(needs: Needs) {
    super(needs.ai, EMPTY);
    this.needs = needs;
    this.files = new DesignFiles(needs.maker.folder, needs.maker.mayWrite);
  }

  protected async keep() {
    await this.files.write("make.json", MakeFile, { format: 1, ...this.state, ...this.taken, concept: this.agreed });
    await this.files.write("made.json", MadeFile, { format: 1, parts: this.made });
    await this.files.write("story.json", StoryFile, { format: 1, ...this.story });
  }

  override get busy() {
    return super.busy || this.later !== null;
  }

  protected override async endAll() {
    this.stop();
    this.later?.stop.abort();
    this.needs.maker.close();
    await this.later?.over;
    await super.endAll();
  }

  /** How the machine came to be: each step of its plan, and its parts in the order their real shapes were there. */
  told = (): MakeStory => this.story;

  /** What the files of a machine from before the story was kept still tell: its plan as it is, and when each shape was written. */
  private async storyOfFiles(): Promise<MakeStory> {
    const { plan, parts } = this.state;
    if (!plan) return { idea: null, plan: [], parts: [] };
    const ready = Object.entries(parts).flatMap(([id, { state }]) => (state === "ready" ? [id] : []));
    const written = await Promise.all(ready.map(async (id) => ({ id, when: await stat(path.join(this.needs.maker.partFolder(id), "mesh.json")).then(({ mtimeMs }) => mtimeMs, () => 0) })));
    return { idea: null, plan: [{ at: null, line: null, change: stepOf(NO_PLAN, plan) }], parts: written.sort((a, b) => a.when - b.when).map(({ id }) => ({ at: null, id })) };
  }

  /** Keeps what makes `plan` another one than before. Sizes changed by hand one after the other are one step. */
  private keepStep(plan: MakePlan, line: string | null) {
    const change = stepOf(this.taken.plan ?? NO_PLAN, plan);
    const last = this.story.plan.at(-1);
    if (Object.keys(change).length === 0) return;
    const before = line === null && last?.line === null && last.at !== null ? last.change : null;
    const step = { at: this.at(), step: this.state.step, line, change: before ? { ...change, sizes: changePlan({ ...NO_PLAN, sizes: before.sizes as MakePlan["sizes"] }, { sizes: change.sizes as MakePlan["sizes"] }).sizes } : change };
    this.story = { ...this.story, plan: [...(before ? this.story.plan.slice(0, -1) : this.story.plan), step] };
  }

  /** Takes a plan in: from now on it is the machine's. A size that Kinora changed is as she designed it again. */
  private take(plan: MakePlan, whole = this.taken.whole, designed = stillByHand(this.state.designed, this.taken.plan, plan)) {
    this.taken = { plan, whole };
    this.change({ plan, whole, designed });
  }

  /** The page draws each part of a step from the moment its last word is written, and not only when the step is handed in. */
  protected override written(sent: string, tool: string) {
    if (sent.length < this.ahead.upTo) this.ahead = { upTo: 0, looked: -Infinity };
    if (performance.now() - this.ahead.looked < LOOKS_MS) return;
    this.ahead.looked = performance.now();
    const read = readSoFar(sent);
    if (!read || read.upTo <= this.ahead.upTo) return;
    this.ahead.upTo = read.upTo;
    if (tool.endsWith("_idea")) return this.sketching(read.value);
    const { step: _, next: __, finished: ___, ...change } = read.value as Drawing;
    const { plan } = readPlan(drawn(this.taken.plan ?? NO_PLAN, change, this.state.step === "details").plan);
    if (!plan || helperParts(plan).length > 0) return;
    const { machine } = resolveSoFar(plan);
    if (machine) this.change({ plan, whole: false, at: change.parts?.slice(-1).map(({ id }) => id) ?? this.state.at, parts: { ...Object.fromEntries(plan.parts.map(({ id }) => [id, WAITING])), ...this.state.parts } });
  }

  /** The real shape of a part is there. */
  private keepPart(id: string) {
    this.story = { ...this.story, parts: [...this.story.parts.filter((part) => part.id !== id), { at: this.at(), id }] };
  }

  protected settled(): Partial<MakeState> {
    const { stage, parts } = this.state;
    const there = this.state.step === "concept" ? this.agreed?.ideas.length : this.taken.plan;
    return {
      ...this.taken,
      at: [],
      concept: this.agreed,
      ...(stage !== "done" && stage !== "plan" && { stage: there ? ("plan" as const) : ("start" as const) }),
      parts: Object.fromEntries(Object.entries(parts).map(([id, part]) => [id, part.state === "drawing" || part.state === "checking" ? { ...part, state: "waiting" as const } : part])),
    };
  }

  /** A file of the machine: its STEP file, every drawing in one package, or one part's drawing or shape. Nothing when it isn't there yet. */
  async read(kind: "step" | "zip" | "mesh" | DrawingKind, part = ""): Promise<Uint8Array<ArrayBuffer> | null> {
    const name = { step: "machine.step", zip: "drawings.zip", mesh: path.join("parts", part, "mesh.json") }[kind as string] ?? path.join("drawings", part, `drawing.${kind}`);
    return readFile(this.file(name)).then((bytes) => new Uint8Array(bytes), () => null);
  }

  private get efforts() {
    const { most, rest } = effortsOf(this.state.options.effort);
    return this.needs.efforts ?? { concept: rest, layout: rest, details: most, part: rest };
  }

  private file = (name: string) => path.join(this.needs.maker.folder, name);

  /** Reads what was saved before. A run that was cut off is over. */
  async open(): Promise<this> {
    const saved = await this.files.read("make.json", MakeFile);
    if (saved) {
      const { format: _, ...state } = saved;
      this.state = { ...state, chat: this.cutOff(state.chat), running: false, now: null };
    } else if (this.files.damaged.size > 0) this.state = { ...this.state, error: told(say("errors.designDamaged", { file: DesignFiles.aside("make.json") })) };
    // Nothing was made yet: it begins with the first step.
    if (!this.state.plan && !this.state.concept) this.state = { ...this.state, step: "concept" };
    if (this.state.behind) this.state = { ...this.state, behind: "stopped" };
    this.taken = { plan: this.state.plan, whole: this.state.whole };
    this.agreed = this.state.concept;
    this.made = (await this.files.read("made.json", MadeFile))?.parts ?? {};
    const { format: _, ...story } = (await this.files.read("story.json", StoryFile)) ?? { format: 1, ...(await this.storyOfFiles()) };
    this.story = story;
    return this;
  }

  private part(id: string, next: Partial<PartProgress>) {
    this.change({ parts: { ...this.state.parts, [id]: { ...(this.state.parts[id] ?? WAITING), ...next } } });
  }

  // What the engineer does.

  /** The engineer's words: they start the step the machine is at, or change it. */
  say = (message: string, pictures: Picture[] = [], options = this.state.options) =>
    this.spoken(message, options, async (words) => {
      if (this.state.step === "concept") {
        if (!this.agreed) await this.askMaker();
        if (!this.stopper.signal.aborted) await this.sketch(words + makerWords(message, this.state.options.suppliers), pictures);
      }
      else if (await this.draft(words, pictures)) await this.goOn();
    });

  /** Whose cylinders and fittings, asked once before she begins: also with Automatic, since it is the engineer's money. */
  private async askMaker() {
    const { options } = this.state;
    const kind = askedKind(this.said().join("\n"), options.suppliers);
    if (!kind) return;
    const best = SUPPLIES[kind][0]!;
    const none = t("make.suppliers.none");
    const [answer] = await this.ask([{ question: t("make.suppliers.ask", { kind: t(`make.suppliers.kinds.${kind}`), maker: best }), options: [best, none], pick: best }]);
    if (answer === null || answer === undefined) return;
    const suppliers = { ...options.suppliers, [kind]: makerIn(kind, answer === none ? null : answer) };
    this.change({ options: { ...this.state.options, suppliers } });
    await this.needs.keepMakers?.(suppliers).catch(() => undefined);
  }

  /** This is how it shall work, with these sizes: the layout begins. */
  choose = (id: string, sizes: Record<string, number> = {}) => {
    this.setIdea(id, sizes);
    return this.work(() => this.toLayout(id));
  };

  /** What stands there is right: the real parts come next, or the machine is built. */
  approve = () => this.work(() => (this.state.step === "layout" ? this.toDetails() : this.buildAll()));

  /** Back to an earlier step. What came after it is thrown away: the page asks first. */
  back(to: "concept" | "layout") {
    const { running, step, layout, concept } = this.state;
    if (running || step === to || (to === "concept" ? !concept : step !== "details" || !layout)) return;
    this.story = { ...this.story, plan: this.story.plan.filter(({ step }) => step !== "details"), parts: [] };
    this.begin(to, to === "layout" ? layout : null, true, { stage: "plan", layout: null });
  }

  // From step to step.

  /** Each step has a talk of its own, with the data of the one before, and not its words. */
  private begin(step: MakeStep, plan: MakePlan | null, whole: boolean, more: Partial<MakeState> = {}) {
    this.taken = { plan, whole };
    this.tally.clear();
    this.change({ step, ...this.taken, session: null, total: null, parts: {}, at: [], built: false, behind: null, designed: {}, look: [], checks: [], error: null, ...more });
  }

  /** The turn about how it works. With Automatic the recommended idea goes on by itself. */
  private async sketch(words: string, pictures: Picture[]) {
    this.change({ stage: "planning" });
    void this.needs.maker.warmUp();
    const ended = await this.conceptRun(words, pictures, this.efforts.concept);
    const ideas = this.agreed?.ideas.filter((idea) => mechanismOf(idea).mechanism) ?? [];
    this.change({ stage: ideas.length > 0 ? "plan" : "start", now: null, ...(ended.end !== "done" || ideas.length === 0 ? { error: ended.message ?? (ideas.length === 0 ? t("make.noIdea") : null) } : {}) });
    const best = ideas.find((idea) => idea.best) ?? ideas[0];
    if (this.state.options.auto && ended.end === "done" && best && !this.stopper.signal.aborted) await this.toLayout(best.id);
  }

  private async toLayout(id: string) {
    const idea = this.agreed?.ideas.find((one) => one.id === id);
    if (!idea || this.state.step !== "concept") return;
    const plan = { ...planOf(idea, NO_PLAN), name: this.agreed!.name || idea.name };
    this.story = { idea, plan: [{ at: this.at(), step: "layout", line: null, change: stepOf(NO_PLAN, plan) }], parts: [] };
    this.begin("layout", plan, false, { stage: "planning", chosen: id, layout: null, now: t("make.now.thinking") });
    if ((await this.draft(this.asked("Draw the layout now."))) && this.state.options.auto) await this.goOn();
  }

  private async toDetails() {
    const plan = this.taken.plan;
    if (!plan || !this.taken.whole) throw new Error(t("make.notWhole"));
    this.begin("details", screwGroups(plan), false, { stage: "planning", layout: plan, now: t("make.now.thinking") });
    if (await this.draft(this.asked("The layout is approved. Add the details now."))) await this.goOn();
  }

  /** On to the next step without the engineer's yes: with Automatic, and from the parts' plan to the parts, which takes no yes of its own. */
  private async goOn() {
    const { step, options, concept } = this.state;
    if (step === "layout" && options.auto) await this.toDetails();
    else if (step === "details" && (options.auto || concept)) await this.buildAll();
  }

  private said = () => this.state.chat.flatMap((event) => (event.type === "turn" ? [event.message] : []));

  /** What the engineer asked for so far, for a talk that heard none of it, and what to do now. */
  private asked(now: string) {
    return [`The engineer's own words so far:\n${this.said().join("\n")}`, now, ...(this.state.options.auto ? [NO_QUESTIONS] : [])].join("\n\n") + makerWords("", this.state.options.suppliers);
  }

  /** What a talk begins with: what the machine must do, and the data of the step before. */
  private beginWords(): string {
    const { concept, chosen, step } = this.state;
    const plan = this.taken.plan;
    if (!plan) return "";
    const idea = concept?.ideas.find(({ id }) => id === chosen);
    if (!concept || !idea) return `The plan now:\n${JSON.stringify(plan)}\n\n`;
    const how: Partial<ConceptIdea> = { name: idea.name, how: idea.how, points: idea.points, bodies: idea.bodies };
    return [
      needWords(concept.needs),
      step === "layout" && `How it works, as the engineer chose it: points and bodies of the sketch, where they stand at rest:\n${JSON.stringify(how)}`,
      step === "layout" && "In the plan already: sizes, derived, joints and cycle. A joint waits for the part it moves, by its id. One with a `pin` also needs a port of the pin's name on its part, at the point where the two meet. A body that stands still or is the product gets its part too.",
      `The plan ${step === "layout" ? "so far" : "now"}:\n${JSON.stringify(Object.fromEntries(Object.entries(plan).filter(([, value]) => value?.length !== 0)))}`,
      "",
    ]
      .filter((one) => one !== false)
      .join("\n\n");
  }

  /** One turn on the plan. False when it is not good enough to go on. */
  private async draft(words: string, pictures: Picture[] = []): Promise<boolean> {
    this.change({ stage: "planning" });
    void this.needs.maker.warmUp();
    const ended = await this.plannerRun(this.state.step, `${this.state.session ? "" : this.beginWords()}${words}`, pictures);
    const { plan, whole } = this.taken;
    if (!plan || plan.parts.length === 0) {
      this.change({ stage: "start", error: ended.message ?? t("make.noPlan") });
      return false;
    }
    if (ended.end !== "done") this.change({ error: ended.message ?? null });
    // She ended her turn without saying that it is whole: then it is as whole as it gets.
    else if (!whole && !this.stopper.signal.aborted) await this.lookOver(plan, true);
    this.change({ stage: "plan", now: null });
    return ended.end === "done" && !this.stopper.signal.aborted && resolvePlan(this.taken.plan!).machine !== null;
  }

  /** Other values for some of the plan's sizes: only what uses them is made again, without the AI. Refuses those the machine can't take. */
  setSizes = (values: Record<string, number>) => this.changed((plan) => ({ ...plan, sizes: plan.sizes.map((size) => ({ ...size, value: values[size.name] ?? size.value })) }));

  /** Another one of its family for a bought part, such as a light aluminium profile, without the AI. Its strength, screws and nuts are worked out again. */
  setStock = (id: string, chosen: Record<string, string | number>) => this.changed((plan) => swapped(plan, id, chosen));

  /** Another head for one group of screws. Its holes, washers and length follow. */
  setHead = (id: string, head: Head) => this.changed((plan) => ({ ...plan, screws: plan.screws?.map((entry) => (entry.id === id ? { ...entry, head } : entry)) }));

  /** The machine was built, and then a change by hand could not be. The next one that can builds by itself again. */
  private wasBuilt = false;
  /** The changes by hand that came while one was made, or null while none is. */
  private next: ((plan: MakePlan) => MakePlan)[] | null = null;
  /** Makes a change by hand: first the shapes, and then, beside it, what takes longer. One that comes meanwhile stops all of that. */
  private changed = async (change: (plan: MakePlan) => MakePlan): Promise<void> => {
    if (this.next) {
      this.next.push(change);
      this.stopper.abort();
      this.needs.maker.drop();
      return;
    }
    if (this.state.running) return;
    const next = (this.next = [change]);
    await this.work(async () => {
      while (next.length > 0) {
        if (this.stopper.signal.aborted) this.stopper = new AbortController();
        const all = next.splice(0);
        await this.changeOnce((plan) => all.reduce((was, one) => one(was), plan));
      }
      this.next = null;
    }).finally(() => (this.next = null));
  };

  private async changeOnce(change: (plan: MakePlan) => MakePlan) {
    const { plan, stage, whole, designed } = this.state;
    if (!plan) return;
    let next: MakePlan;
    try {
      next = change(plan);
    } catch (error) {
      this.change({ error: sentence((error as Error).message) });
      return;
    }
    // The same again: nothing is out of date.
    if (stage === "done" && JSON.stringify(next) === JSON.stringify(plan)) return;
    const { machine, problems } = whole ? resolvePlan(next) : { machine: resolveSoFar(next).machine, problems: [] };
    if (!machine) {
      this.change({ error: problems[0] ? sentence(problems[0].text) : t("make.cantTake") });
      return;
    }
    this.keepStep(next, null);
    this.take(next, whole, byHand(designed, plan, next));
    if (stage === "done") this.wasBuilt = true;
    if (!this.wasBuilt) return void (await this.lookOver(next, whole));
    try {
      await this.buildShapes(next);
    } catch (error) {
      if (!this.stopper.signal.aborted) throw error;
    }
    this.wasBuilt = this.state.stage !== "done";
  }

  /** Makes only the shapes of `plan`, for the page to show. The rest of it follows (`catchUp`). */
  private async buildShapes(plan: MakePlan) {
    const machine = this.ready(plan);
    this.change({ stage: "building", now: t("make.now.building"), look: [], error: null });
    await this.drawBought(machine, machine.parts);
    await this.buildParts(machine, false);
    if (!this.stopper.signal.aborted) this.change({ stage: "done", built: true, behind: "making", now: null });
  }

  /** The checks, drawings and files that are made beside everything else, and how to stop them. */
  private later: { stop: AbortController; over: Promise<void> } | null = null;

  /** Whatever begins stops what is made beside it. Once it is over, what is still out of date is made from how the machine stands then. */
  protected override async work(job: () => Promise<void>): Promise<void> {
    await super.work(async () => {
      if (this.later) {
        this.later.stop.abort();
        this.needs.maker.drop();
        await this.later.over;
      }
      await job();
    });
    if (!this.state.running && !this.later && !this.ends) this.catchUp();
  }

  /** Has the Python side loaded: a change by hand is on its way. */
  getReady = () => void this.needs.maker.warmUp();

  /** Makes what the last change by hand left out of date. Also asked for by the engineer, when it was cut off. */
  catchUp = () => {
    const { behind, stage, running } = this.state;
    if (!behind || stage !== "done" || running || this.later || this.ends) return;
    const stop = new AbortController();
    const make = async () => {
      this.change({ behind: "making", error: null });
      // The next change finds a program ready, although this work takes the others.
      void this.needs.maker.warmUp();
      try {
        const plan = this.taken.plan!;
        const machine = this.ready(plan);
        const faults = await this.checkBuilt(plan, machine);
        if (stop.signal.aborted) return;
        this.change({ look: faults.map(({ about, text }) => ({ about, text })) });
        await this.finish(machine, stop.signal);
      } catch (error) {
        if (!stop.signal.aborted) this.change({ behind: "stopped", error: error instanceof Error ? error.message : String(error) });
      }
    };
    this.later = { stop, over: make().finally(() => (this.later = null)) };
  };

  // Kinora.

  private async plannerRun(what: string, message: string, pictures: Picture[] = [], more: MakingTool[] = []): Promise<Making> {
    let handed = 0;
    let steps = 0;
    const told = new Told();
    const { step } = this.state;
    this.wasBuilt = false;
    // A turn on the whole machine gets one look at it in the end. One that mends had its look.
    let looked = what !== step;
    // A plan that can't be read yet stays here, so mending it takes only what is wrong.
    let draft: MakePlan = this.taken.plan ?? NO_PLAN;
    const take = async (drawing: Drawing) => {
      this.ahead = { upTo: 0, looked: -Infinity };
      const answer = await takeIn(drawing);
      // What was refused leaves the page again.
      if (this.state.plan !== this.taken.plan) this.change(this.taken);
      return answer;
    };
    const takeIn = async ({ step: line, next, finished, ...change }: Drawing) => {
      const { plan: sent, faults: groupless } = drawn(draft, change, step === "details");
      if (groupless.length > 0) return { text: `Nothing of this was taken in. These groups can't be written:\n${listed(groupless)}\n\nSend the step again with them mended, or with parts of your own in their place.`, failed: true };
      const helpers = helperParts(sent);
      if (helpers.length > 0) return { text: `Nothing of this was taken in: ${helpers.map((id) => `"${id}"`).join(" and ")} ${helpers.length > 1 ? "seem" : "seems"} to be there only to help you plan. The engineer sees every part as one of the machine. Ask \`show_ports\` where ports and holes are, and send the rest again without ${helpers.length > 1 ? "them" : "it"}. Is it a real part of the machine? Then give it the name an engineer would.`, failed: true };
      draft = sent;
      const read = readPlan(sent);
      if (!read.plan) return { text: `These places of the plan can't be read:\n${listed(read.faults)}\n\nThe rest is kept. Mend only these with draw_plan.`, failed: true };
      const plan = { ...read.plan, sizes: withKnownSources(read.plan.sizes, this.state.sources), parts: withKnownSources(read.plan.parts, this.state.sources) };
      draft = plan;
      const before = this.taken.plan;
      this.working(null);
      this.keepStep(plan, line ? String(line).slice(0, 120) : null);
      const whole = (this.taken.whole && before !== null) || finished === true;
      if (!whole) {
        const { machine, faults, open } = await this.lookOver(plan, false);
        if (next) this.working(String(next).slice(0, 120));
        return {
          text: [
            machine ? `Drawn. ${told.standing(machine)}` : "Nothing can be drawn yet.",
            machine && told.fastened(machine),
            machine && told.aired(machine),
            told.faults(faults, "Wrong so far. Mend it with your next step:"),
            open.length > 0 && `Waits for a later step:\n${listed(open.slice(0, 12))}${open.length > 12 ? `\nand ${open.length - 12} more` : ""}`,
            "Go on with the next step. The last one says finished: true.",
          ]
            .filter(Boolean)
            .join("\n\n"),
          failed: !machine,
        };
      }
      handed++;
      const { machine, faults, open } = await this.lookOver(plan, true);
      const inside = open.length > 0 ? `\n\nAs drawn these stand in each other. That is right where one goes through the other or sits in it, and the hole comes in Details. Else move one:\n${listed(open)}` : "";
      const where = machine ? [told.standing(machine), told.fastened(machine), told.aired(machine)].map((part) => part && `\n\n${part}`).join("") : "";
      const close = "End your turn with two or three sentences for the engineer.";
      if (faults.length === 0) {
        if (looked || !machine) return { text: `No fault was found.${inside}${where}\n\n${close}` };
        looked = true;
        const pictures = await this.needs.maker.machinePictures(machine, this.folderOf);
        return {
          text: `The programs found no fault.${inside}${where}\n\nThe pictures show it with its parts as the plan has them: ${pictures.map(({ name }) => name).join("; ")}. Look once at form and place: does it look like a machine an engineer would draw, is something missing, upside down or in the way? If so, mend it with draw_plan. Take no number from a picture. If it is right: ${close}`,
          pictures: pictures.map(({ data }) => ({ type: "image/png" as const, data })),
        };
      }
      if (handed >= MOST.plan) return { text: `These faults are left:\n${listed(faults)}\n\nStop here. The engineer sees them. Say in two sentences what is left.` };
      if (next) this.working(String(next).slice(0, 120));
      return { text: `The plan is in. ${told.faults(faults, "These faults were found:")}${inside}${where}\n\nMend them with draw_plan. Think about why each one is there: a clash often means that the plan needs more room, not that a part must be thinner.`, failed: true };
    };
    const tools: MakingTool[] = [
      {
        name: "draw_plan",
        about: "Draws the next step of the plan, or changes what is there. It holds only what is new or different: each list only its new and changed entries, and `remove` takes entries away. Kinemate places every part, draws it at once before the engineer, and says what it found.",
        shape: {
          step: z.string().min(1).max(90).describe('What this step brings, in at most seven words for the engineer, in the language they wrote in: "Base plate with two posts".'),
          ...(step === "layout" ? LAYOUT_SHAPE : MakePlanChangeShape),
          next: z.string().min(1).max(90).optional().describe("What you work out after this, in at most seven words for the engineer. Left out with the last step."),
          finished: z.boolean().optional().describe("true with the last step: nothing of the machine is missing now. Kinemate then checks all of it."),
        },
        run: (input) => take(input as Drawing),
      },
      this.saysNext(
        ({ parts }) => {
          this.change({ at: Array.isArray(parts) ? parts.map(String) : [] });
          return this.state.plan || steps++ > 0 ? NEXT_STEP : FIRST_STEP;
        },
        { parts: z.array(z.string()).max(12).optional().describe("The parts of the plan it is about, by their ids: they are marked before the engineer while you work.") },
      ),
      {
        name: "show_ports",
        about: "Says what a kind of part on the list comes in and which ports it has, before you use it. With your choices it says where every port, hole and thread is, and for parts of the plan too, in their own frame and in the machine. Changes nothing.",
        shape: {
          stock: z.array(z.object({ item: z.string(), with: z.record(z.string(), z.union([z.string(), z.number()])).optional(), need: z.object({ size: z.string().optional(), slot: z.number().optional(), load: z.number().optional(), span: z.number().optional(), held: z.enum(["one end", "both ends"]).optional() }).optional().describe("Only for `profile` and `tube`: finds one by its outside size (\"40x40\"), slot in mm, and load in N on `span` mm: in the middle of a beam held at both ends, or on the end of a tube held at one.") })).max(12).optional().describe("Kinds of the list. With your choices in `with`, or without to hear what there is to choose from."),
          parts: z.array(z.string()).max(12).optional().describe("Ids of parts of the plan as it stands now."),
        },
        run: async (input) => ({ text: portWords(readPlan(draft).plan ?? this.state.plan, input as PortsAsked) }),
      },
      ...more,
    ];
    const ended = await this.turn(what, { instructions: stepWords(step), message, pictures, tools, effort: this.efforts[step] }, () => handed);
    return ended;
  }

  // The programs.

  /** A fault of one part's shape, for the numbers of the checks. */
  private found(id: string, fault: string) {
    const shapes = this.tally.get("shapes") ?? { found: new Set<string>(), left: 0 };
    this.tally.set("shapes", { ...shapes, found: shapes.found.add(`${id} ${fault}`) });
  }

  /** How far a part went between two looks for clashes, in mm. 0: not looked at closely. */
  private apart = 0;
  private count(faults: readonly Fault[], checks: readonly Check[]) {
    for (const check of checks) {
      const was = this.tally.get(check) ?? { found: new Set<string>(), left: 0 };
      const now = faults.filter((fault) => fault.check === check);
      for (const fault of now) was.found.add(`${fault.about} ${fault.text.replace(/[\d.]+/g, "")}`);
      this.tally.set(check, { found: was.found, left: now.length });
    }
    this.change({ checks: CHECKS.flatMap((name) => (this.tally.has(name) ? [{ name, found: this.tally.get(name)!.found.size, left: this.tally.get(name)!.left, note: "", ...(name === "clashes" && this.apart > 0 && { apart: this.apart }) }] : [])) });
  }

  /**
   * Places, sums and checks a plan, with its parts as blocks. The page sees it at once. One that isn't `whole` yet is looked over as far
   * as it goes: what waits for a later step is `open`, and the engineer is shown no fault.
   */
  private async lookOver(plan: MakePlan, whole: boolean): Promise<{ machine: Resolved | null; faults: Fault[]; open: Problem[] }> {
    const { machine, faults, open } = whole ? { ...lookOverPlan(plan, this.state.step), open: [] } : lookOverSoFar(plan, this.state.step);
    const { concept, chosen, step } = this.state;
    if (whole && machine) faults.push(...lookOverNeeds(machine, concept, chosen));
    const known = this.state.parts;
    const shown = (list: readonly Fault[]) => (whole ? list.map(({ about, text }) => ({ about, text })) : []);
    this.take(plan, whole);
    this.change({
      look: shown(faults),
      built: false,
      now: t("make.now.checkingPlan"),
      ...(machine && { parts: Object.fromEntries(machine.parts.map((part) => [part.id, known[part.id] && this.made[part.id]?.key === keyOf(part, machine, this.made[part.id]?.code) ? known[part.id]! : WAITING])) }),
    });
    if (machine) {
      if (step === "details") faults.push(...(await lookOverWelds(this.needs.maker, machine)));
      const { faults: found, apart } = await lookOverBlocks(this.needs.maker, machine, whole, async (parts) => {
        await this.drawBought(machine, parts);
        const blocks = parts.filter((part) => part.kind === "made");
        await this.drawBlocks(machine, blocks);
        const made = new Set(blocks.map((part) => part.id));
        return (this.folderOf = (id) => (made.has(id) ? this.blocksOf(id) : this.needs.maker.partFolder(id)));
      });
      this.apart = apart;
      // What holds a part may come later. What stands in another part is wrong now.
      for (const fault of found) if (step === "layout" && fault.rest ? false : whole || fault.check === "clashes") faults.push(fault);
        else open.push(fault);
    }
    this.count(faults, step === "layout" ? [...PLAIN, ...(concept ? NEEDS : [])] : [...PLAIN, "holes", "teeth", "machining", "welds", ...(concept ? NEEDS : [])]);
    this.change({ look: shown(faults), now: whole && faults.length > 0 ? t("make.now.mending") : t("make.now.thinking") });
    return { machine, faults, open };
  }

  private readonly blocksOf = (id: string) => path.join(this.needs.maker.folder, "blocks", id);
  /** Draws made parts as their blocks, those that are new, changed, or no longer in their folder. */
  private async drawBlocks(machine: Resolved, parts: readonly Part[]) {
    const fresh = parts.filter((part) => this.made[`blocks ${part.id}`]?.key !== keyOf(part, machine) || !existsSync(path.join(this.blocksOf(part.id), "body.bin")));
    if (fresh.length > 0) await this.needs.maker.rough(fresh, this.blocksOf);
    for (const part of fresh) this.made[`blocks ${part.id}`] = { key: keyOf(part, machine) };
  }

  /** Draws the bought parts, and the product, that are new or changed, or that were gone for a while. */
  private async drawBought(machine: Resolved, parts: readonly Part[]) {
    const fresh = parts.filter((part) => part.kind !== "made" && (this.made[part.id]?.key !== keyOf(part, machine) || this.state.parts[part.id]?.state !== "ready"));
    // Stopped halfway, its files are neither the old nor the new ones.
    for (const part of fresh) delete this.made[part.id];
    const facts = await this.needs.maker.rough(fresh);
    for (const part of fresh) {
      this.keepPart(part.id);
      this.made[part.id] = { key: keyOf(part, machine) };
      this.part(part.id, { ...WAITING, state: "ready", by: "kit", mark: this.made[part.id]!.key, ...facts[part.id] });
    }
  }

  /** What she says while she mends is a guess until the machine is checked again. */
  private unsure: string[] | null = null;
  protected override says(text: string) {
    if (this.unsure) this.unsure.push(text);
    else super.says(text);
  }

  /** Her words about the mending count only while something is left. With nothing left, the program says how it ended. */
  private settle(mended: number, left: number) {
    const words = this.unsure ?? [];
    this.unsure = null;
    if (mended === 0) return;
    if (left > 0) for (const text of words) this.says(text);
    else this.says(t("make.chat.mended", { count: mended }));
  }

  /** The machine of `plan`, when it can be built. */
  private ready(plan: MakePlan): Resolved {
    if (!this.state.whole) throw new Error(t("make.notWhole"));
    const { machine, problems } = resolvePlan(plan);
    if (!machine) throw new Error(problems[0]?.text);
    const helpers = helperParts(plan);
    if (helpers.length > 0) throw new Error(t("make.helperLeft", { parts: plan.parts.filter(({ id }) => helpers.includes(id)).map(({ name }) => name).join(", ") }));
    return machine;
  }

  /** Builds what is new or changed, checks the whole machine, lets Kinora mend it, and saves it. */
  private async buildAll() {
    try {
      await this.buildRounds();
    } finally {
      // Stopped while she mended: what she says next is hers again.
      this.unsure = null;
    }
  }

  private async buildRounds() {
    let looked = false;
    let mended = 0;
    for (let round = 0; ; round++) {
      const plan = this.state.plan!;
      const machine = this.ready(plan);
      this.change({ stage: "building", now: t("make.now.building"), look: [], behind: null });
      await this.drawBought(machine, machine.parts);
      await this.buildParts(machine, true);
      if (this.stopper.signal.aborted) return;
      this.change({ stage: "checking", now: t("make.now.checking") });
      const faults = await this.checkBuilt(plan, machine);
      this.settle(mended, faults.length);
      mended = 0;
      const last = faults.length === 0 || round >= MOST.mend;
      this.change({ look: faults.map(({ about, text }) => ({ about, text })) });
      // What she wrote herself gets one look at the whole. Our kit's parts were seen with the plan.
      const look: boolean = faults.length === 0 && !looked && round < MOST.mend && Object.values(this.state.parts).some((part) => part.by === "kinora");
      if (last && !look) {
        await this.finish(machine);
        return;
      }
      this.change({ now: look ? t("make.now.looking") : t("make.now.mending") });
      if (!look) [this.unsure, mended] = [[], faults.length];
      const changed = look ? await this.lookAt(machine) : await this.mend(faults);
      looked ||= look;
      if (this.stopper.signal.aborted) return;
      if (!changed) {
        this.settle(mended, faults.length);
        await this.finish(machine);
        return;
      }
    }
  }

  private async checkBuilt(plan: MakePlan, machine: Resolved): Promise<Fault[]> {
    const broken = machine.parts.filter((part) => this.state.parts[part.id]?.state !== "ready");
    const { concept, chosen } = this.state;
    const faults: Fault[] = [...lookOverPlan(plan).faults, ...lookOverNeeds(machine, concept, chosen), ...broken.map((part): Fault => ({ check: "shapes", about: part.id, text: this.state.parts[part.id]?.fault ?? "it was not built" }))];
    // A part with no shape of its own stands in as its blocks.
    const stand = new Set(broken.map((part) => part.id));
    await this.drawBlocks(machine, broken);
    const welds = await lookOverWelds(this.needs.maker, machine);
    const checked = await this.needs.maker.check(machine, (id) => (stand.has(id) ? this.blocksOf(id) : this.needs.maker.partFolder(id)));
    this.apart = checked.apart;
    faults.push(...welds, ...foundIn(machine, checked));
    this.count(faults, [...PLAIN, "holes", "teeth", "machining", "welds", ...(concept ? NEEDS : [])]);
    const shapes = this.tally.get("shapes") ?? { found: new Set<string>(), left: 0 };
    this.tally.set("shapes", { ...shapes, left: broken.length });
    this.count([], []);
    return faults;
  }

  /** Kinora gets the faults once, and changes the plan or has a part drawn again. False when she changed nothing. */
  private mend = (faults: readonly Fault[]) =>
    this.again("mend", `The parts are built and the machine was checked on its real shapes. These faults were found:\n${listed(faults)}\n\nMend them where they come from: with draw_plan, or with redo_part for the shape of one part. Never take away what was asked to get rid of a fault. Then end your turn with one sentence about what you changed. The programs build and check it again right after: never send the engineer to look at a spot for you. What can't be mended, leave: the engineer sees it.`);

  /** One look at the finished machine. She may find a fault, but no check is ever passed by it. */
  private async lookAt(machine: Resolved): Promise<boolean> {
    const pictures = await this.needs.maker.machinePictures(machine, this.needs.maker.partFolder);
    return this.again(
      "look",
      `The machine is built, and every check passed. The pictures: ${pictures.map(({ name }) => name).join("; ")}. Look once at form and place. If a part is wrong in form, or something is missing or upside down, mend it with redo_part or draw_plan. Else end your turn with the one word "right".`,
      pictures.map(({ data }) => ({ type: "image/png" as const, data })),
    );
  }

  private async again(what: string, message: string, pictures: Picture[] = []): Promise<boolean> {
    const before = this.state.plan;
    const redo: MakingTool = {
      name: "redo_part",
      about: "Has one made part written again by hand, with your words for who writes it. For a fault of its shape that the plan doesn't cause.",
      shape: { part: z.string(), what: z.string().min(1).max(600).describe("What is wrong with its shape, and what to do instead.") },
      run: async (input) => {
        const { part, what: words } = input as { part: string; what: string };
        const plan = this.state.plan!;
        if (!plan.parts.some((one) => one.id === part && one.kind === "made")) return { text: `"${part}" is no made part.`, failed: true };
        this.take({ ...plan, parts: plan.parts.map((one) => (one.id === part ? { ...one, build: `${one.build ?? ""} ${words}`.trim().slice(-1200) } : one)) });
        return { text: "It will be written again when your turn ends." };
      },
    };
    await this.plannerRun(what, message, pictures, [redo]);
    return before !== this.state.plan;
  }

  /** Every made part that isn't there yet, up to `builders` of them at the same time. */
  private async buildParts(machine: Resolved, ask: boolean) {
    const todo = machine.parts.filter((part) => part.kind === "made" && (this.made[part.id]?.key !== keyOf(part, machine, this.made[part.id]?.code) || this.state.parts[part.id]?.state !== "ready"));
    // The program that stands behind a part may still fit: with the new numbers it costs no tokens.
    for (const part of todo) this.part(part.id, { state: "waiting", fault: null });
    const next = async (): Promise<void> => {
      const part = todo.shift();
      if (!part || this.stopper.signal.aborted) return;
      await this.buildPart(machine, part, ask);
      return next();
    };
    // All of them are over when this is, also when one of them breaks off: nobody writes into a folder after it.
    const ends = await Promise.allSettled(Array.from({ length: this.state.options.builders }, next));
    const broken = ends.find((end) => end.status === "rejected");
    if (broken) throw broken.reason;
  }

  private async buildPart(machine: Resolved, part: Part, ask: boolean) {
    const began = performance.now();
    const old = this.made[part.id]?.code;
    let fault: string | null = null;
    const keep = (built: Extract<Built, { ok: true }>, by: "kit" | "kinora", code?: string) => {
      const key = keyOf(part, machine, code);
      this.keepPart(part.id);
      this.made[part.id] = { key, code };
      this.part(part.id, { state: "ready", by, fault: null, mark: hash([key, code]), size: built.size, mass: built.mass, drawing: false });
    };
    const attempt = async (code: string): Promise<string | null> => {
      this.part(part.id, { state: "checking", tries: (this.state.parts[part.id]?.tries ?? 0) + 1 });
      const built = await this.needs.maker.build(part, machine.sizes, code);
      if (!built.ok) {
        this.found(part.id, (fault = built.faults.join("; ")));
        return fault;
      }
      await this.needs.maker.keep(this.needs.maker.partFolder(part.id), "part.py", code);
      keep(built, "kinora", code);
      return (fault = null);
    };
    const fromKit = async () => {
      if (part.build || this.needs.kit === false) return false;
      this.part(part.id, { state: "checking" });
      const built = (await this.needs.maker.kit([part]))[part.id]!;
      if (built.ok) keep(built, "kit");
      else this.found(part.id, (fault = built.faults.join("; ")));
      return built.ok;
    };
    const there = (await fromKit()) || (old !== undefined && (await attempt(old)) === null);
    if (!there && ask) {
      this.part(part.id, { state: "drawing" });
      let tries = 0;
      const own = new AbortController();
      const halt = () => own.abort();
      this.stopper.signal.addEventListener("abort", halt, { once: true });
      const again = old && fault ? `\n\nThis program made it before the plan changed, and now fails (${fault}):\n${old}` : "";
      const ended = await this.run(`part ${part.id}`, {
        instructions: BUILDER,
        message: partWords(machine, part) + again,
        effort: this.efforts.part,
        signal: own.signal,
        tools: [
          {
            name: "try_part",
            about: "Runs your program in the locked box and checks the part.",
            shape: { code: z.string().min(20).max(20_000).describe("The whole Python program.") },
            run: async ({ code }) => {
              tries++;
              const wrong = await attempt(String(code)).catch((error: unknown) => {
                if (error instanceof MakerError) halt();
                throw error;
              });
              if (tries >= MOST.part) {
                // No more words are needed, and none are paid for.
                setTimeout(halt, 0);
                return { text: "That was the last try." };
              }
              if (wrong === null) {
                const pictures = await this.needs.maker.partPictures(part);
                return { text: "Measured right. The pictures show it from the front left and from below.", pictures: pictures.map((data) => ({ type: "image/png" as const, data })) };
              }
              this.part(part.id, { state: "drawing" });
              return { text: `Not yet:\n${wrong}`, failed: true };
            },
          },
        ],
      }, () => tries);
      this.stopper.signal.removeEventListener("abort", halt);
      if (this.state.parts[part.id]?.state !== "ready") fault ??= ended.message ?? "Kinora handed in no program for it";
      const { tokens } = ended.cost;
      this.part(part.id, { tokens: (this.state.parts[part.id]?.tokens ?? 0) + tokens.in + tokens.out + tokens.cacheRead + tokens.cacheWrite });
    }
    this.part(part.id, { seconds: (performance.now() - began) / 1000, ...(this.state.parts[part.id]?.state !== "ready" && { state: this.stopper.signal.aborted ? "waiting" : "fault", fault }) });
  }

  /** The STEP file, the drawings, and the module's next revision. */
  private async finish(machine: Resolved, signal = this.stopper.signal) {
    const { maker } = this.needs;
    const missing = machine.parts.filter((part) => this.state.parts[part.id]?.state !== "ready");
    for (const part of missing) {
      await maker.standIn(this.blocksOf(part.id), maker.partFolder(part.id));
    }
    if (!this.state.behind) this.change({ stage: "drawing", now: t("make.now.drawings") });
    const step = this.file("machine.step");
    const made = machine.parts.filter((part) => part.kind === "made" && !missing.includes(part));
    const noDrawing = (about: string, why: string) => signal.aborted || this.change({ look: [...this.state.look, { about, text: t("make.noDrawings", { why }) }] });
    const drawn = maker.drawings(machine, made, this.file("drawings.zip")).then(
      ({ drawings, faults }) => {
        for (const part of made) this.part(part.id, { drawing: part.id in drawings, dwg: drawings[part.id]?.no_dwg === null });
        for (const [id, why] of Object.entries(faults)) noDrawing(id, why);
        for (const [id, { missed }] of Object.entries(drawings)) if (missed.length > 0) this.change({ look: [...this.state.look, { about: id, text: t("make.noSize", { sizes: missed.join(", ") }) }] });
        for (const why of new Set(Object.values(drawings).flatMap(({ no_dwg }) => no_dwg ?? []))) noDrawing(machine.name, why);
      },
      (error: Error) => noDrawing(machine.name, error.message),
    );
    const written = maker.step(machine, step);
    await Promise.allSettled([drawn, written]);
    const names = await written;
    if (signal.aborted) return;
    if (!this.state.behind) this.change({ now: t("make.now.saving") });
    const revision = await this.needs.save({ machine, names, step: createReadStream(step) }, signal);
    this.change({ revision, stage: "done", built: true, behind: null, now: null });
  }
}

/** One call of `draw_plan`. */
type Drawing = MakePlanChange & { step?: string; next?: string; finished?: boolean };

/** The checks every plan goes through, and the one of a machine that began with a concept. */
const PLAIN: readonly Check[] = ["plan", "sums", "clashes", "flush", "air", "floating", "hands"];
const NEEDS: readonly Check[] = ["needs"];

/** What a layout can say: the plan without holes, fits, features and what is worked out on them, so she reads and thinks of none. */
const LAYOUT_SHAPE: z.ZodRawShape = (() => {
  const { bends: _bends, chains: _chains, tolerances: _tolerances, screws: _screws, ...rest } = MakePlanChangeShape;
  const ports = z.array(PlanPort.omit({ hole: true, fit: true, datum: true, controls: true, ra: true })).max(24).optional().describe("Where a made part or the product meets others. A bought part has the ports of the list.");
  const parts = z.array(PlanPart.omit({ features: true, build: true, origin: true, welds: true }).extend({ ports }).partial().required({ id: true })).max(30).optional();
  return { ...rest, parts: parts.describe((MakePlanChangeShape.parts as z.ZodType).description!) };
})();

/** Raise it when our own kit draws something another way, so parts it made before are made again. */
const KIT = 8;

/** What a part's shape comes from: the same key, the same shape. A program may read any size of the plan, so those count too. */
function keyOf(part: Part, machine: Resolved, code = ""): string {
  const read = [...new Set([...code.matchAll(/\bsize\.(\w+)/g)].map(([, name]) => name!))].sort();
  return hash([part.blocks, part.features, part.ports.map(({ name, spots, out, along, hole }) => [name, spots, out, along, hole]), part.stock?.sizes, part.build, part.material, part.density, read.map((name) => [name, machine.sizes[name]]), ...(code ? [] : [KIT])]);
}

/** What the sizes of `next` were before the engineer changed them by hand, without those that are as they were. */
function byHand(designed: MakeState["designed"], plan: MakePlan, next: MakePlan): MakeState["designed"] {
  const before = new Map(plan.sizes.map(({ name, value }) => [name, value]));
  return Object.fromEntries(next.sizes.flatMap(({ name, value }) => {
    const own = designed[name] ?? before.get(name) ?? value;
    return own === value ? [] : [[name, own]];
  }));
}
/** The sizes that are still as the engineer set them, now that Kinora changed the plan. */
function stillByHand(designed: MakeState["designed"], plan: MakePlan | null, next: MakePlan): MakeState["designed"] {
  const before = new Map(plan?.sizes.map(({ name, value }) => [name, value]));
  return Object.fromEntries(next.sizes.flatMap(({ name, value }) => (name in designed && before.get(name) === value ? [[name, designed[name]!]] : [])));
}
