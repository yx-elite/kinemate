import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";
import type { MakingTool, Picture } from "@kinemate/ai";
import { ChangeFile, type ChangeState, MachineChange, MachineChangeShape, type MotionFile, type PartFate } from "@kinemate/schema";
import { say, t, told } from "@kinemate/words";
import { z } from "zod";
import { type Ai, Conversation, effortsOf, NO_TALK } from "../conversation.ts";
import { DesignFiles } from "../files.ts";
import { findParts, type GivenMachine, leavesOf, machineWords, played, withEnds } from "./given.ts";
import type { Fate, GivenMaker, LeafChange } from "./given-maker.ts";
import type { DrawingKind } from "../maker.ts";
import { WEB } from "../kinora/words.ts";
import { CHANGER, measuredWords, triedWords } from "./words.ts";

export { GivenMaker } from "./given-maker.ts";
export type { GivenMachine } from "./given.ts";

/** The changed machine: its STEP file, and the motion with its steps' new ends. */
export type Changed = { name: string; step: Readable; motion: MotionFile | null };
type Needs = {
  maker: GivenMaker;
  ai: Ai;
  /** The machine as the module has it now. */
  load: () => Promise<GivenMachine>;
  /** Saves the changed machine as the module's next STEP revision, and gives that revision. */
  save: (changed: Changed) => Promise<string>;
};

/** How often Kinora may hand in a change before the rest goes to the engineer. */
const MOST_TRIES = 10;
const VIEWS = ["front left", "back right", "below", "front", "left"] as const;
const EMPTY: ChangeState = { ...NO_TALK, stage: "start", from: null, count: 0, change: null, fates: [], checked: null };

/** Kinora changes a machine a person gave: she plans what changes, and programs carry it out and check it. */
export class ChangeSession extends Conversation<ChangeState> {
  private readonly needs: Needs;
  private readonly files: DesignFiles;
  private machine: GivenMachine | null = null;

  constructor(needs: Needs) {
    super(needs.ai, EMPTY);
    this.needs = needs;
    this.files = new DesignFiles(needs.maker.folder, needs.maker.mayWrite);
  }

  private file = (...name: string[]) => path.join(this.needs.maker.folder, ...name);

  /** Reads what was saved before. A run that was cut off is over. */
  async open(): Promise<this> {
    const saved = await this.files.read("change.json", ChangeFile);
    if (saved) {
      const { format: _, ...state } = saved;
      this.state = { ...state, running: false, now: null };
    } else if (this.files.damaged.size > 0) this.state = { ...this.state, error: told(say("errors.designDamaged", { file: DesignFiles.aside("change.json") })) };
    return this;
  }

  protected keep() {
    return this.files.write("change.json", ChangeFile, { format: 1, ...this.state });
  }

  protected override async endAll() {
    this.stop();
    this.needs.maker.close();
    await super.endAll();
  }

  protected settled(): Partial<ChangeState> {
    const { stage, change } = this.state;
    return stage === "done" || stage === "plan" ? {} : { stage: change ? "plan" : "start" };
  }

  /** A file of the finished change: every file in one package, or one part's drawing. */
  read = (name: "machine.step" | "changes.zip" | { part: string; kind: DrawingKind }) =>
    readFile(name === "machine.step" ? this.file(name) : typeof name === "string" ? this.file("parts", name) : this.file("parts", name.part, `drawing.${name.kind}`)).then((bytes) => new Uint8Array(bytes), () => null);

  /** The machine as it stands now. Another file than last time starts a new talk about it. */
  private async given(): Promise<GivenMachine> {
    this.machine = await this.needs.load();
    const { revision, parts } = this.machine;
    if (this.state.from !== revision) this.change({ from: revision, count: parts.parts.length, change: null, fates: [], checked: null, look: [], session: null, total: null });
    return this.machine;
  }

  /** The engineer's words: what is different now, or what to change in the plan. */
  say = (message: string, pictures: Picture[] = [], options = this.state.options) =>
    this.spoken(message, options, async (words) => {
      this.change({ stage: "planning", now: t("make.now.reading") });
      const machine = await this.given();
      this.change({ now: t("make.now.thinking") });
      const known = this.state.session ? "" : `${machineWords(machine)}\n\n${this.state.change ? `The change planned so far:\n${JSON.stringify(this.state.change)}\n\n` : ""}The engineer says:\n`;
      let tries = 0;
      const ended = await this.turn("change", { instructions: CHANGER + WEB, message: `${known}${words}`, pictures, tools: this.tools(machine, () => ++tries), effort: effortsOf(options.effort).most }, () => tries);
      if (ended.end !== "done") this.change({ error: ended.message ?? null });
      if (!this.state.change) return;
      this.change({ stage: "plan", now: null });
      if (options.auto && ended.end === "done" && this.state.fates.some((one) => !one.product)) await this.build();
    });

  private tools(machine: GivenMachine, count: () => number): MakingTool[] {
    const exact = (paths: readonly string[]) => {
      const unknown = paths.filter((one) => leavesOf([one], machine.parts.parts).length === 0);
      return unknown.length > 0 ? `There is no part at: ${unknown.join("; ")}. Copy paths from the list, or use find_parts.` : null;
    };
    return [
      {
        name: "find_parts",
        about: "Lists the parts whose path has all of these words in it, with their boxes, such as the screws of one sub-assembly.",
        shape: { words: z.string().min(1).max(200) },
        run: async ({ words }) => ({ text: findParts(machine, String(words)) }),
      },
      {
        name: "measure_parts",
        about: "Measures parts on their exact shapes, as drawn: box, round walls, and where a plane cuts each one clean.",
        shape: { paths: z.array(z.string()).min(1).max(12) },
        run: async (input) => {
          const paths = input.paths as string[];
          const wrong = exact(paths);
          if (wrong) return { text: wrong, failed: true };
          return { text: measuredWords(await this.needs.maker.measure(machine.files, leavesOf(paths, machine.parts.parts).slice(0, 24))) };
        },
      },
      {
        name: "try_change",
        about: "Hands in the whole change. Kinemate carries it out on the exact shapes, plays the cycle and says what runs into what. The last one you hand in is the plan the engineer sees.",
        shape: MachineChangeShape,
        run: async (input) => {
          const read = MachineChange.safeParse(input);
          if (!read.success) return { text: `It can't be read: ${read.error.issues.map(({ path: at, message }) => `${at.join(".")}: ${message}`).slice(0, 8).join("; ")}`, failed: true };
          const wrong = exact(read.data.parts.flatMap(({ parts }) => parts)) ?? this.wrongEnds(machine, read.data);
          if (wrong) return { text: wrong, failed: true };
          const tries = count();
          const { text, faults } = await this.tryOut(machine, read.data);
          const ours = read.data.parts.some((one) => !one.product);
          if (faults > 0 && ours && tries >= MOST_TRIES) return { text: `${text}\n\nStop here. The engineer sees what is left. Say in two sentences why.` };
          return { text, failed: faults > 0 && ours };
        },
      },
      {
        name: "show_parts",
        about: "Shows some parts with the change in them, at one moment of the cycle, in one or two small pictures. Changed shapes are amber. For form and place only: take no number from it.",
        shape: { paths: z.array(z.string()).min(1).max(40), at: z.number().min(0).describe("Seconds in the cycle."), views: z.array(z.enum(VIEWS)).min(1).max(2) },
        run: async (input) => {
          const { paths, at, views } = input as { paths: string[]; at: number; views: string[] };
          const wrong = exact(paths);
          if (wrong) return { text: wrong, failed: true };
          const { change } = this.state;
          const play = played(machine, change?.ends ?? []);
          const pose = play.poses.reduce((best, one) => (Math.abs(one.at - at) < Math.abs(best.at - at) ? one : best));
          const pictures = await this.needs.maker.show(machine.files, leafChanges(machine, change), leavesOf(paths, machine.parts.parts).slice(0, 120), play.movers, pose.now, views);
          return { text: `At ${pose.at} s: ${views.join(", then ")}.`, pictures: pictures.map((data) => ({ type: "image/png" as const, data })) };
        },
      },
    ];
  }

  private wrongEnds(machine: GivenMachine, change: MachineChange): string | null {
    const steps = new Map(machine.motion?.steps.map((step) => [step.id, step]));
    for (const { step, to } of change.ends ?? []) {
      const found = steps.get(step);
      if (found?.do !== "move") return `"${step}" is no step that moves a slide or a turn.`;
      const group = machine.motion!.groups.find(({ id }) => id === found.group);
      if (group && group.kind !== "carried" && (to < 0 || (to > group.travel && !(group.kind === "turn" && group.spins)))) return `Step "${step}" can't end at ${to}: ${group.name} goes from 0 to ${group.travel}.`;
    }
    return null;
  }

  /** Carries a change out and checks it through the cycle. The page sees it at once. */
  private async tryOut(machine: GivenMachine, change: MachineChange): Promise<{ text: string; faults: number }> {
    this.change({ now: t("make.now.playing") });
    const play = played(machine, change.ends ?? []);
    const tried = await this.needs.maker.tried(machine.files, leafChanges(machine, change), play);
    const { text, faults } = triedWords(tried);
    this.change({ change, fates: fatesOf(machine, change, tried.fates), look: faults.map(({ about, text }) => ({ about, text: `${about.split("/").at(-1)} ${text}` })), checked: { moments: tried.moments, pairs: tried.measured, before: 0 }, now: t("make.now.thinking") });
    return { text, faults: faults.length };
  }

  /** The change is right: make the new files. */
  approve = () => this.work(() => this.build());

  private async build() {
    const { change, from } = this.state;
    const machine = this.machine?.revision === from ? this.machine : await this.given();
    if (!change || !this.state.change) return;
    this.change({ stage: "building", now: t("make.now.building") });
    const step = this.file("machine.step");
    const own = change.parts.filter((one) => !one.product).flatMap(({ parts }) => leavesOf(parts, machine.parts.parts));
    const { fates, faults, missed, ...made } = await this.needs.maker.written(machine.name, machine.files, leafChanges(machine, change), [...new Set(own)], step, this.file("parts"));
    const said = [...Object.entries(faults).map(([mark, why]) => [mark, t("make.noDrawings", { why })] as const), ...Object.entries(missed).flatMap(([mark, sizes]) => (sizes.length > 0 ? [[mark, t("make.noSize", { sizes: sizes.join(", ") })] as const] : []))];
    const look = said.map(([mark, text]) => ({ about: Object.entries(fates).find(([, fate]) => fate.mark === mark)?.[0] ?? machine.name, text }));
    this.change({ fates: fatesOf(machine, change, fates, made), look: [...this.state.look, ...look], now: t("make.now.saving") });
    const revision = await this.needs.save({ name: `${machine.name}`, step: createReadStream(step), motion: machine.motion && withEnds(machine.motion, change.ends ?? []) });
    this.change({ revision, stage: "done", now: null });
  }
}

/** The change as the Python side carries it out: sub-assemblies as the parts in them. */
const leafChanges = (machine: GivenMachine, change: MachineChange | null): LeafChange[] =>
  (change?.parts ?? []).map(({ parts, how, axis, at, by, keep = "low", d, to, move }) => ({ parts: leavesOf(parts, machine.parts.parts), how, axis, at, by, keep, d, to, move }));

/** One line for each different thing that happened: equal parts with an equal change stand together. */
function fatesOf(machine: GivenMachine, change: MachineChange, fates: Record<string, Fate>, { files = {}, drawings = {}, dwg = [] }: { files?: Record<string, string>; drawings?: Record<string, string>; dwg?: string[] } = {}): PartFate[] {
  const shapes = new Map(machine.parts.parts.map(({ path, shape }) => [path, { shape, name: machine.parts.shapes[shape]?.name ?? "" }]));
  const products = new Set(change.parts.filter((one) => one.product).flatMap(({ parts }) => leavesOf(parts, machine.parts.parts)));
  const rows = new Map<string, PartFate>();
  for (const [at, { what, by, was, now, mark }] of Object.entries(fates)) {
    if (what === "stays") continue;
    const { shape, name } = shapes.get(at)!;
    const key = what === "moves" ? `${shape} moves ${by.map(Math.abs).join()}` : mark;
    const known = rows.get(key);
    if (known) known.paths.push(at);
    else rows.set(key, { paths: [at], name: name || at.split("/").at(-1)!, what, product: products.has(at), by, was, now, drawing: drawings[at] ?? null, dwg: dwg.includes(drawings[at] ?? ""), file: files[at] ?? null });
  }
  const order = { longer: 0, shorter: 0, changed: 0, moves: 1, stays: 2 };
  return [...rows.values()].sort((a, b) => Number(b.product) - Number(a.product) || order[a.what] - order[b.what] || b.paths.length - a.paths.length);
}
