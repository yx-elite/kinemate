import type { Making, MakingEvent, MakingSettings, MakingTool, Picture } from "@kinemate/ai";
import { type MakeOptions, type MakeTalk, RunEffort, type RunEvent, USUAL_EFFORT } from "@kinemate/schema";
import { say, t, told } from "@kinemate/words";
import { inWords, KinemateError, LockLostError, NewerFormatError, NewerModuleError } from "@kinemate/workspace";
import { z } from "zod";

/** Runs the AI once: `runMaking` of the AI package with the person's own connection. */
export type Ai = (settings: Omit<MakingSettings, "folder">) => Promise<Making>;

/** What a talk starts with. */
export const NO_TALK: MakeTalk = { now: null, thinking: null, running: false, options: { auto: false, builders: 3 }, chat: [], look: [], sources: [], usage: [], seconds: 0, startedAt: null, revision: null, session: null, total: null, error: null };

/** What she hears with Automatic. */
export const NO_QUESTIONS = "(The engineer chose Automatic: don't ask, choose yourself.)";

/** How hard she thinks where it matters most, and for the rest: the same up to the usual effort, and one less above it. Measured, more there only costs. */
export const effortsOf = (most: RunEffort = USUAL_EFFORT) => {
  const at = RunEffort.options.indexOf(most);
  return { most, rest: at > RunEffort.options.indexOf(USUAL_EFFORT) ? RunEffort.options[at - 1]! : most };
};

/** How long after a write that failed the next one is tried, in ms: the drive may be back. */
const AGAIN_MS = 10_000;

/** Kinora works: a second message would be lost. Nothing was sent. */
export class KinoraBusyError extends KinemateError {
  constructor() {
    super("KINORA_BUSY", say("errors.kinoraBusy"));
  }
}

type Question = { question: string; options: string[]; /** The one that is recommended, word for word. */ pick: string };
type Asked = Pick<MakingSettings, "instructions" | "message" | "tools" | "effort"> & Partial<MakingSettings>;

/** The last whole sentence of `said`, without signs of Markdown. None before the first one ends, or when it is too long to read at a glance. */
export function lastSaid(said: string): string | null {
  const sentences = said.replace(/[*`#]/g, "").match(/[^\s.!?。！？][^\n]*?[.!?。！？](?=\s|$)/g) ?? [];
  return sentences.findLast((one) => one.length >= 12 && one.length <= 180) ?? null;
}

/** One talk between an engineer and Kinora about a machine, and the work that goes on beside it: what the page shows stands in `state`. */
export abstract class Conversation<State extends MakeTalk> {
  state: State;
  /** Goes up with every change, so a page can wait for the next one. */
  version = Date.now();
  protected stopper = new AbortController();
  private readonly ai: Ai;
  private waiting = new Set<() => void>();
  private answers = new Map<string, (answer: string | null) => void>();
  private started = 0;
  /** The row of the chat that runs, by its id. */
  private line: string | null = null;
  /** The write that goes on, and whether something changed since it began. */
  private saving: Promise<void> | null = null;
  private dirty = false;
  private retry: NodeJS.Timeout | undefined;
  /** Why the last write failed, in words, until one goes well. */
  unsaved: string | null = null;
  /** The piece of work that goes on. */
  private going: Promise<void> | null = null;
  private ending: Promise<void> | null = null;
  /** It is over for good: nothing is written and nothing starts any more. */
  closed = false;

  constructor(ai: Ai, empty: State) {
    this.ai = ai;
    this.state = empty;
  }

  /** Writes what must still be there after a restart. */
  protected abstract keep(): Promise<void>;
  /** What the state becomes when a piece of work ends, however it ended. */
  protected abstract settled(): Partial<State>;

  protected change(next: Partial<State>) {
    this.state = { ...this.state, ...next };
    this.tellPages();
    this.save();
  }

  private tellPages() {
    this.version++;
    for (const wake of this.waiting) wake();
    this.waiting.clear();
  }

  /** Writes how it stands now, one write after the other. What changes meanwhile goes into the next one. */
  private save() {
    this.dirty = true;
    if (this.closed || this.saving) return;
    clearTimeout(this.retry);
    this.saving = this.saveAll().finally(() => (this.saving = null));
  }

  private async saveAll() {
    while (this.dirty && !this.closed) {
      this.dirty = false;
      try {
        await this.keep();
        if (this.unsaved === null) continue;
        this.unsaved = null;
      } catch (error) {
        this.unsaved = told(say("errors.designNotSaved", { why: inWords(error)?.message ?? String(error) }));
        // Somebody else builds it now, or a newer Kinemate saved it: what stands in this memory is no longer the design.
        if (error instanceof LockLostError || error instanceof NewerModuleError || error instanceof NewerFormatError) void this.end();
        else {
          this.dirty = true;
          this.retry = setTimeout(() => this.save(), AGAIN_MS).unref();
        }
        return this.tellPages();
      }
      this.tellPages();
    }
  }

  /** Everything that changed is on the disk, or `unsaved` says why not. */
  async saved(): Promise<void> {
    while (this.saving) await this.saving;
  }

  /** Whether something goes on that writes files or costs money. */
  get busy(): boolean {
    return this.going !== null;
  }

  /** Ends all work for good, and lets go once the last of it is saved: the module is somebody else's now, or gone. */
  end(): Promise<void> {
    return (this.ending ??= this.endAll());
  }

  protected get ends() {
    return this.ending !== null;
  }

  protected async endAll(): Promise<void> {
    this.stop();
    await this.going;
    await this.saved();
    clearTimeout(this.retry);
    this.closed = true;
    this.tellPages();
  }

  /** The same for what every talk has. */
  protected set(next: Partial<MakeTalk>) {
    this.change(next as Partial<State>);
  }

  /** Waits until something is newer than `seen`, or `ms` are over. */
  news(seen: number, ms: number): Promise<void> {
    if (this.version > seen) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => (clearTimeout(timer), this.waiting.delete(done), resolve());
      const timer = setTimeout(done, ms);
      this.waiting.add(done);
    });
  }

  protected tell(event: RunEvent) {
    this.set({ chat: [...this.state.chat, { ...event, at: this.at() }] });
  }

  /** The tool she says with what she works out next, for the engineer who waits. `goOn` is what she hears back. */
  protected saysNext(goOn: (input: Record<string, unknown>) => string, more: z.ZodRawShape = {}): MakingTool {
    return {
      name: "working_on",
      about: "Tells the engineer, who waits, what you work out next. Changes nothing.",
      shape: { line: z.string().min(1).max(90).describe("At most seven words, in the language the engineer wrote in."), ...more },
      run: async (input) => {
        this.working(String(input.line).slice(0, 120));
        return { text: goOn(input) };
      },
    };
  }

  /** What Kinora works out now, as a row of the chat that runs until the next one. Without words the last one ends. */
  protected working(words: string | null) {
    if (this.line) this.tell({ type: "tool-end", id: this.line, failed: false });
    this.line = words && crypto.randomUUID();
    if (this.line) this.tell({ type: "tool", id: this.line, tool: "working_on", words: words!, paths: [] });
  }

  /** Takes out the rows that never ended: a stop or a crash cut them off. */
  protected cutOff(chat: State["chat"]): State["chat"] {
    const ended = new Set(chat.flatMap((event) => (event.type === "tool-end" ? [event.id] : [])));
    return chat.filter((event) => event.type !== "tool" || ended.has(event.id));
  }

  /** Seconds since the chat began. */
  protected at() {
    if (!this.state.startedAt) this.set({ startedAt: new Date().toISOString() });
    return (Date.now() - Date.parse(this.state.startedAt!)) / 1000;
  }

  setOptions = (options: MakeOptions) => this.set({ options });

  answer(id: string, answer: string | null) {
    this.answers.get(id)?.(answer);
  }

  stop() {
    this.stopper.abort();
    for (const end of this.answers.values()) end(null);
  }

  /** One thing at a time. Whatever goes wrong is told, and the machine stays as it is. */
  protected work(job: () => Promise<void>): Promise<void> {
    if (this.state.running || this.ends) return Promise.resolve();
    return (this.going = this.workOn(job).finally(() => (this.going = null)));
  }

  private async workOn(job: () => Promise<void>): Promise<void> {
    this.stopper = new AbortController();
    this.started = performance.now();
    this.set({ running: true, error: null });
    try {
      await job();
    } catch (error) {
      this.set({ error: error instanceof Error ? error.message : String(error) });
    }
    if (this.line && !this.stopper.signal.aborted && !this.state.error) this.working(null);
    this.line = null;
    this.set({ chat: this.cutOff(this.state.chat) });
    // You stopped it yourself: that is no fault.
    if (this.stopper.signal.aborted) this.set({ error: null });
    this.change({ ...this.settled(), running: false, now: null, thinking: null, seconds: this.state.seconds + (performance.now() - this.started) / 1000 });
  }

  /** Fails while Kinora works: then what the engineer writes would be lost. */
  assertFree() {
    if (this.state.running || this.ends) throw new KinoraBusyError();
  }

  /** What the engineer writes starts a piece of work. `job` gets their words as Kinora reads them. */
  protected async spoken(message: string, options: MakeOptions, job: (words: string) => Promise<void>): Promise<void> {
    this.assertFree();
    return this.work(async () => {
      this.set({ options, now: t("make.now.thinking") });
      // A talk stopped before it got a name: she knows nothing of it, so she hears those words again.
      const before = this.state.session ? [] : this.state.chat.flatMap((event) => (event.type === "turn" ? [event.message] : []));
      const words = before.length > 0 ? `The engineer said before:\n${before.join("\n\n")}\n\nNow the engineer says:\n${message}` : message;
      this.tell({ type: "turn", message, find: false });
      await job(options.auto ? `${words}\n\n${NO_QUESTIONS}` : words);
    });
  }

  /** One run of Kinora's, with what it took. */
  protected async run(what: string, settings: Asked, tries: () => number): Promise<Making> {
    const ended = await this.ai({ web: false, model: this.state.options.model, signal: this.stopper.signal, onEvent: () => {}, ...settings });
    const { tokens, usd } = ended.cost;
    this.set({ usage: [...this.state.usage, { what, effort: settings.effort, tries: tries(), seconds: ended.seconds, ...tokens, usd, ...(ended.searched?.searches && { searched: ended.searched }) }] });
    return ended;
  }

  /** The next turn of the talk itself: she still knows what was said before, and may ask. */
  protected async turn(what: string, settings: Asked, tries: () => number): Promise<Making> {
    const { options, session, total } = this.state;
    const ended = await this.run(what, {
      ...settings,
      tools: [...settings.tools, ...(options.auto ? [] : [this.askTool()])],
      web: true,
      resume: session ?? undefined,
      before: total ?? undefined,
      onEvent: (event) => this.heard(event),
    }, tries);
    if (ended.session) this.set({ session: ended.session, total: ended.total ?? this.state.total });
    return ended;
  }

  private heard(event: MakingEvent) {
    // One word after her last look: nothing for the engineer to read.
    if (event.type === "text" && /^"?right"?\.?$/i.test(event.text)) return;
    if (event.type === "thinking") return this.thinks(event.said);
    if (event.type === "text") this.says(event.text);
    else if (event.type === "writing" && /_(plan|idea)$/.test(event.tool)) {
      const now = t(event.tool.endsWith("_idea") ? "make.now.sketching" : "make.now.writing", { letters: Math.max(1, Math.round(event.sent.length / 1000)) });
      if (now !== this.state.now) this.set({ now });
      this.written(event.sent, event.tool);
    } else if (event.type === "web") this.tell(event.row);
    else if (event.type === "sources") {
      const known = new Set(this.state.sources.map(({ url }) => url));
      this.set({ sources: [...this.state.sources, ...event.sources.filter(({ url }) => !known.has(url))].slice(0, 60) });
    }
  }

  /** What goes on while nothing new can be seen. `said` is what her program tells of her thoughts so far, and null once they end. */
  private thinks(said: string | null) {
    const { thinking } = this.state;
    if (said === null) return this.set({ thinking: null });
    const about = lastSaid(said) ?? thinking?.about ?? null;
    if (!thinking || about !== thinking.about) this.set({ thinking: { since: thinking?.since ?? new Date().toISOString(), about } });
  }

  /** What she says to the engineer. */
  protected says(text: string) {
    this.tell({ type: "text", text });
  }

  /** Hears what she has written so far of what she is about to hand in. */
  protected written(_sent: string, _tool: string) {}

  private askTool(): MakingTool {
    return {
      name: "ask_engineer",
      about: "Asks the engineer, once, and waits for the answers. Only what changes the machine.",
      shape: {
        questions: z
          .array(z.object({ question: z.string().min(1).max(200), options: z.array(z.string().min(1).max(80)).min(2).max(4), pick: z.string().describe("The option you would take yourself, word for word.") }))
          .min(1)
          .max(4),
      },
      run: async (input) => {
        const questions = (input as { questions: Question[] }).questions;
        const answers = await this.ask(questions);
        return { text: questions.map(({ question, options, pick }, k) => `${question}\n${answers[k] ?? `No answer. Take your own pick: ${options.includes(pick) ? pick : options[0]}`}`).join("\n\n") };
      },
    };
  }

  /** Asks the engineer and waits, one answer for each question, or nothing where there came none. */
  protected async ask(questions: readonly Question[]): Promise<(string | null)[]> {
    this.working(null);
    const set = crypto.randomUUID();
    const waits = performance.now();
    const found = await Promise.all(
      questions.map(async ({ question, options, pick }, place) => {
        const id = crypto.randomUUID();
        const answered = new Promise<string | null>((resolve) => this.answers.set(id, resolve));
        // The pick stands first.
        const ordered = options.includes(pick) ? [pick, ...options.filter((one) => one !== pick)] : options;
        this.tell({ type: "question", id, question, options: ordered, recommended: [ordered[0]!], ...(questions.length > 1 && { set: { id: set, place, of: questions.length } }) });
        const answer = await answered;
        this.answers.delete(id);
        this.tell({ type: "answer", id, answer });
        return answer;
      }),
    );
    this.started += performance.now() - waits;
    return found;
  }
}
