import { answerFrom, CantStartError, capabilitiesOf, errorText, forgetSession, QUESTION_INSTRUCTIONS, questionMessage, screenNow, startRun } from "@kinemate/ai";
import { previewUpdate } from "@kinemate/geometry";
import { type AskedKinora, type AskedNews, costOf, cycleAsked, defaultModelOf, EMPTY_MOTION, leftToCheck, NO_COST, type RunCost, type RunEffort, type RunEnd, type RunModel, type UpdateAnswer, type UpdateAnswers, type UpdateQuestion, type UpdateReply, USAGE_ASKED_LENGTH, type UsageLine } from "@kinemate/schema";
import { say, t } from "@kinemate/words";
import { addUsage, currentRevision, type HeldLock, KinemateError, loadSettings, localQuestionsFolder, makeRunFolder, noteRun, readMotion, removeRunFolder, runInputs, usedModel } from "@kinemate/workspace";
import { AiRunBusyError, helperRuns, QUIET_LIMIT_MS, type Runs, type Setup, yourSetup } from "./ai-runs";
import { type Ask, type AsksKept, keptAsks, newsOrTimeout, stopAnswered, stopAsk, wakeAll } from "./ai-running";
import { type ModuleRef, moduleKey } from "./module-ref";

/** What the tool box tells her once her answer is taken. */
const TAKEN = "Taken. The engineer sees it now. You are done.";

/** The question isn't asked any more, such as after another answer. */
export class QuestionGoneError extends KinemateError {
  constructor() {
    super("QUESTION_GONE", say("errors.questionGone"));
  }
}

type Choice = { model?: RunModel; effort: RunEffort; ask: boolean };

/**
 * Asks Kinora one question of the compare page. She looks at the newer file through the tool box, and hands in an answer that fits the
 * question or says that she can't tell. It changes nothing: the page shows it, and the person accepts it. One run at a time on a
 * module, a chat's or a question's. See "One question of the compare page" in docs/ai-runs.md.
 */
export function createAsks({
  setup = yourSetup,
  forget = forgetSession,
  runs = helperRuns(),
  kept = keptAsks(),
}: {
  setup?: () => Promise<Setup>;
  forget?: (session: string, folder: string) => Promise<void>;
  runs?: Pick<Runs, "running" | "finished">;
  kept?: AsksKept;
} = {}) {
  function wake() {
    kept.news += 1;
    wakeAll(kept.waiting);
  }

  /** What was asked about the update to `to`. One whose question is still being read isn't there yet. */
  const about = (module: ModuleRef, to: string) => [...kept.asks].filter((ask) => ask.key === moduleKey(module) && ask.to === to && !ask.hidden && "asks" in ask.question);

  const shown = (module: ModuleRef, to: string): AskedNews => ({
    news: kept.news,
    asked: about(module, to).map(({ question, startedAt, reply }): AskedKinora => ({ question, startedAt, ...(reply && { reply }) })),
  });

  /** Asks about question `id` of the update to revision `to`, as it is with these `answers`. Gives once the run has started. */
  async function start(held: HeldLock, to: string, id: string, answers: UpdateAnswers, choice: Choice): Promise<void> {
    // Read before anything is awaited: another window, in another language, may ask for a page meanwhile.
    const screen = screenNow();
    const busy = runs.running(held);
    if (busy) throw new AiRunBusyError(busy);
    const before = [...kept.asks].filter(({ key }) => key === moduleKey(held));
    stopAnswered(before);
    const ask: Ask = { key: moduleKey(held), moduleName: held.moduleId, to, startedAt: new Date().toISOString(), question: { id } as UpdateQuestion };
    // Taken at once, before anything is awaited, so a second start at the same moment is refused.
    kept.asks.add(ask);
    let folder: string | undefined;
    try {
      const preview = await previewUpdate(held.root, held.moduleId, to, answers);
      const question = preview.questions.find((found) => found.id === id);
      if (!question) throw new QuestionGoneError();
      ask.question = question;
      // An older answer to the same question goes, and so do those about another file.
      for (const other of before) if (other.to !== to || other.question.id === id) kept.asks.delete(other);
      wake();
      const [from, inputs, motion, how] = await Promise.all([currentRevision(held.root, held.moduleId), runInputs(held, { revision: to, placement: preview.machine.placement }), readMotion(held.root, held.moduleId, cycleAsked(question)), setup()]);
      ask.moduleName = inputs.module.name;
      ask.place = { workspace: inputs.workspace.id, module: inputs.module.id };
      // One that has its answer may still be writing its usage line.
      await Promise.all([...before.map((other) => other.finished), runs.finished(held)]);
      ({ folder } = await makeRunFolder({ ...inputs, motion: undefined, proposals: undefined, answerWithin: 60, asks: "question" }));
      const model = choice.model ?? defaultModelOf(how.connection.kind);
      const message = questionMessage({ question, motion: motion ?? EMPTY_MOTION, changes: preview.changes, from: from ?? "the file from before", to, screen });
      await begin(ask, held, answers, { ...choice, model }, how, folder, inputs, message);
    } catch (error) {
      kept.asks.delete(ask);
      wake();
      if (folder) await removeRunFolder(folder);
      throw error instanceof CantStartError ? new KinemateError("AI_CANT_START", error.said) : error;
    }
  }

  /** Whether `answer` fits the question: the update takes it, so the question is no longer open. */
  async function fits(held: HeldLock, { to, question }: Ask, answers: UpdateAnswers, answer: UpdateAnswer): Promise<boolean> {
    const { machine } = await previewUpdate(held.root, held.moduleId, to, { ...answers, [question.id]: answer });
    return !leftToCheck(machine.motion).some(({ id }) => id === question.id);
  }

  async function begin(ask: Ask, held: HeldLock, answers: UpdateAnswers, choice: Choice, how: Setup, folder: string, inputs: Awaited<ReturnType<typeof runInputs>>, message: string) {
    const startedAt = performance.now();
    const sessions = new Set<string>();
    let cost = NO_COST;
    let limits: Pick<UsageLine, "limit" | "windows"> = {};
    const usage = (ended: RunEnd, end: RunCost & { seconds: number } = { ...cost, seconds: (performance.now() - startedAt) / 1000 }): UsageLine => {
      const model = usedModel(choice.model, ask.run?.models() ?? {});
      return {
        format: 1,
        at: new Date().toISOString(),
        workspace: inputs.workspace,
        module: inputs.module,
        adapter: how.connection.kind,
        ...(model && { model }),
        ...costOf(end),
        models: ask.run?.models() ?? {},
        seconds: end.seconds,
        ended,
        ...limits,
        asked: t(`compare.asks.${ask.question.asks}`).slice(0, USAGE_ASKED_LENGTH),
      };
    };
    let noting = Promise.resolve();
    const note = () => void (noting = noting.then(() => noteRun(folder, { format: 1, usage: usage("app-closed") }).catch(() => {})));
    note();
    const reply = (said: UpdateReply) => {
      ask.reply = said;
      wake();
    };
    const { spendingLimitUsd, spendingLimitOn } = await loadSettings();
    // The first folder no other question works in now.
    let number = 1;
    while (kept.folders.has(number)) number += 1;
    kept.folders.add(number);
    const leave = () => void kept.folders.delete(number);
    const work = localQuestionsFolder(number);
    const run = await startRun(
      {
        python: how.python,
        folder,
        work,
        message,
        instructions: QUESTION_INSTRUCTIONS,
        model: choice.model ?? "",
        effort: choice.effort,
        // You asked her to look at the machine, so the tool box runs at once. With Ask first, the web stays closed: no card here can ask you.
        ...(choice.ask && { ask: "web" as const }),
        ...(capabilitiesOf(how.connection).paysPerRun && spendingLimitOn && { spendingLimitUsd }),
        quietLimitMs: QUIET_LIMIT_MS,
        onEvent(event) {
          if (event.type === "session") sessions.add(event.id);
          if (event.type === "cost") cost = costOf(event);
          if (event.type === "limit") limits = { limit: { window: event.window, used: event.used, resetsAt: event.resetsAt, status: event.status }, ...(event.windows && { windows: event.windows }) };
          if (event.type === "cost" || event.type === "limit") note();
          if (event.type === "permission") ask.run?.permit(event.id, false);
        },
        async onReply({ answer: words, why }) {
          if (ask.reply) return "You have answered already. You are done.";
          if (words === undefined) reply({ says: "unsure", why });
          else {
            const answer = answerFrom(ask.question, words);
            const taken = await fits(held, ask, answers, answer);
            // You may have stopped her meanwhile.
            if (ask.stopWith) return "The engineer stopped you. You are done.";
            if (!taken) return `Not taken: "${words}" doesn't fit the question. Write the answer exactly as the message says, or set cannot_tell.`;
            reply({ says: "answer", answer, why });
          }
          return TAKEN;
        },
      },
      how.connection,
    ).catch((error: unknown) => {
      leave();
      throw error;
    });
    ask.run = run;
    if (ask.stopWith) run.stop(ask.stopWith);
    ask.finished = run.ended.then(async (end) => {
      // One that was stopped after her answer did what was asked, so it counts as done.
      const ended = ask.reply && end.end === "stopped" ? "done" : end.end;
      if (!ask.reply) {
        // One you stopped is as if you never asked.
        if (end.end === "stopped" || end.end === "lock-lost" || end.end === "app-closed") {
          kept.asks.delete(ask);
          wake();
        } else reply({ says: "nothing", end: end.end, ...(end.message && { message: end.message }) });
        if (end.log) console.error(`Kinora couldn't answer a question: ${end.message}\n${end.log.join("\n")}`);
      }
      await noting;
      await addUsage(usage(ended, end)).catch((error: unknown) => console.error("Kinemate couldn't add to the usage file:", errorText(error)));
      await Promise.all([...sessions].map((session) => forget(session, work).catch(() => {})));
      await removeRunFolder(folder).catch((error: unknown) => console.error("Kinemate couldn't delete a run folder:", errorText(error)));
      if (ask.hidden) kept.asks.delete(ask);
      else ask.over = true;
      leave();
    });
  }

  return {
    start,

    /** What was asked about the update to `to`, and the replies. With `waitMs`, a page that knows of `after` waits up to that long for news. */
    async news(module: ModuleRef, to: string, { after, waitMs = 0 }: { after?: number; waitMs?: number } = {}): Promise<AskedNews> {
      if (waitMs > 0 && after === kept.news) await newsOrTimeout(kept.waiting, waitMs);
      return shown(module, to);
    },

    /** Stops the run that answers question `id`. */
    stop(module: ModuleRef, to: string, id: string) {
      for (const ask of about(module, to)) if (ask.question.id === id) stopAsk(ask, "stopped");
    },

    /** Forgets the module's questions once it is on another file, and stops one that goes on. */
    forget(module: ModuleRef) {
      for (const ask of [...kept.asks].filter(({ key }) => key === moduleKey(module))) {
        stopAsk(ask, "stopped");
        if (ask.over) kept.asks.delete(ask);
        else ask.hidden = true;
      }
      wake();
    },
  };
}

export type Asks = ReturnType<typeof createAsks>;

let made: Asks | undefined;

/** The questions of the compare page in this helper process. */
export const helperAsks = (): Asks => (made ??= createAsks());
