"use client";

import type { UpdateQuestion } from "@kinemate/schema";
import { listText, t } from "@kinemate/words";
import { Check, Sparkles } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useBuilder } from "@/components/builder-state";
import { Ticking, WorkingMark } from "@/components/motion/chat-steps";
import { useProviderStatus } from "@/components/provider/ai-status";
import { ConnectAi, type Connecting } from "@/components/provider/connect-ai";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { ENGINES } from "@/lib/agent";
import { endText } from "@/lib/run-text";
import { type Answer, answerText, type Before, choicesOf, chosenOf, isSuggested, nameOf, same } from "./compare-words";
import type { Asked } from "./question-answers";
import type { useAsks } from "./use-asks";

/** The ways to Kinora the page has, from `useAsks`. */
export type Kinora = ReturnType<typeof useAsks>;

/** Where Kinora stands with one question. Her answer changes nothing before you accept it. */
type State = { at: "working"; from: number } | { at: "suggests"; answer: string; why: string; accepted: boolean } | { at: "agrees" | "unsure" | "failed"; why: string };

/** Her answer in a few words. For which part is which, the new parts by name. */
const words = (question: UpdateQuestion, answer: Answer, before: Before) =>
  question.asks === "which" ? listText((answer as (string | null)[]).map((path) => (path ? nameOf(path) : t("compare.ask.which.none")))) : answerText(question, answer, before);

/** Her answer as the card shows it, beside the answer the question has now: what she says once, that you already have, needs no Accept. */
function stateOf({ question, before, answer }: Asked, about: NonNullable<ReturnType<Kinora["about"]>>): State {
  if ("failed" in about && about.failed) return { at: "failed", why: about.failed };
  const reply = "reply" in about ? about.reply : undefined;
  if (!reply) return { at: "working", from: Date.parse(about.startedAt) };
  if (reply.says === "unsure") return { at: "unsure", why: reply.why };
  if (reply.says === "nothing") {
    const why = reply.end === "done" ? t("compare.kinora.nothing") : endText(reply.end);
    return { at: "failed", why: (reply.end === "failed" && reply.message) || why };
  }
  const accepted = same(answer, reply.answer);
  if (accepted && isSuggested(question, answer)) return { at: "agrees", why: reply.why };
  return { at: "suggests", answer: words(question, reply.answer, before), why: reply.why, accepted };
}

/** Kinora's part of a question, under its answers: the button to ask her, then what she says. */
export function AskKinora({ kinora, ...asked }: Asked & { kinora: Kinora }) {
  const { question, before, onAnswer } = asked;
  const { status } = useProviderStatus();
  const { canEdit } = useBuilder();
  const [connecting, setConnecting] = useState<Connecting | null>(null);
  const about = kinora.about(question);
  // Nothing to choose from, so nothing to ask.
  if ((question.asks === "which" && question.new.length === 0) || (question.asks === "reach" && question.steps.length === 0)) return null;
  if (!about) {
    if (status?.state === "not-chosen") {
      return (
        <>
          <button type="button" onClick={() => setConnecting({})} className="card-row -mx-1.5 flex min-h-8 items-center gap-2.5 px-1.5 text-left text-(length:--fs-row) text-muted-foreground">
            <Mark />
            {t("compare.kinora.connect")}
          </button>
          <ConnectAi open={connecting} onClose={() => setConnecting(null)} />
        </>
      );
    }
    const why = !canEdit ? t("compare.startFirst") : kinora.elsewhere(question) ? t("compare.kinora.busy") : null;
    const button = (
      <Button variant="raised" size="sm" disabled={why !== null} onClick={() => void kinora.ask(question)}>
        <Sparkles />
        <span>{t("compare.kinora.ask")}</span>
      </Button>
    );
    return (
      <div className="flex items-center gap-2 pt-1.5">
        {why ? (
          <Tip label={why}>
            {/* A button that is off hears no pointer, so what holds it does. */}
            <span className="flex shrink-0">{button}</span>
          </Tip>
        ) : (
          button
        )}
        <RunsOn />
      </div>
    );
  }
  const accept = () => {
    if (!("reply" in about) || about.reply?.says !== "answer") return;
    const { answer } = about.reply;
    onAnswer(answer, Boolean(chosenOf(choicesOf(question, before), answer)?.own));
  };
  return (
    <section aria-label={t("compare.kinora.name")} aria-live="polite" className="kinora-note arrive -mx-1.5 mt-1 flex flex-col gap-1.5 p-2.5 pl-1.5">
      <Says state={stateOf(asked, about)} onAsk={() => void kinora.ask(question)} onStop={() => kinora.stop(question)} onAccept={accept} />
    </section>
  );
}

function Says({ state, onAsk, onStop, onAccept }: { state: State; onAsk: () => void; onStop: () => void; onAccept: () => void }) {
  switch (state.at) {
    case "working":
      return (
        <Line mark={<WorkingMark />} end={<Button variant="raised" size="sm" onClick={onStop}>{t("chat.box.stop")}</Button>}>
          <span className="text-foreground">{t("compare.kinora.looks")}</span>
          <span className="text-(length:--fs-row) leading-4.5 text-muted-foreground tabular-nums">
            <Ticking from={state.from} />
          </span>
        </Line>
      );
    case "suggests":
      return (
        <>
          <Line
            end={
              state.accepted ? (
                <span className="flex h-7 items-center gap-1.5 text-(length:--fs-row) text-muted-foreground">
                  <Check aria-hidden size={14} />
                  {t("compare.kinora.accepted")}
                </span>
              ) : (
                <Button size="sm" onClick={onAccept}>
                  {t("compare.kinora.accept")}
                </Button>
              )
            }
          >
            <span className="text-(length:--fs-row) leading-4.5 text-muted-foreground">{t("compare.kinora.suggests")}</span>
            <span className="font-semibold text-foreground">{state.answer}</span>
          </Line>
          <Why>{state.why}</Why>
        </>
      );
    case "agrees":
    case "unsure":
      return (
        <>
          <Line>
            <span className="font-semibold text-foreground">{t(`compare.kinora.${state.at}`)}</span>
          </Line>
          <Why>{state.why}</Why>
        </>
      );
    case "failed":
      return (
        <>
          <Line end={<Button variant="raised" size="sm" onClick={onAsk}>{t("compare.kinora.again")}</Button>}>
            <span className="font-semibold text-foreground">{t("compare.kinora.failed")}</span>
          </Line>
          <Why>{state.why}</Why>
        </>
      );
  }
}

const Mark = () => (
  <span className="grid w-4 shrink-0 place-items-center">
    <Sparkles aria-hidden size={14} />
  </span>
);

function Line({ mark, end, children }: { mark?: ReactNode; end?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-5 items-center gap-2.5">
      {mark ? <span className="grid w-4 shrink-0 place-items-center">{mark}</span> : <Mark />}
      <p className="flex min-w-0 flex-1 flex-col text-(length:--fs-name) leading-5">{children}</p>
      {end}
    </div>
  );
}

const Why = ({ children }: { children: ReactNode }) => <p className="pl-6.5 text-(length:--fs-row) leading-4.5 text-muted-foreground wrap-anywhere">{children}</p>;

/** What she runs on, because asking sends the change to it. */
function RunsOn() {
  const { status } = useProviderStatus();
  if (!status || status.state === "not-chosen") return null;
  return <span className="min-w-0 truncate text-(length:--fs-row) text-muted-foreground">{(status.state === "ready" && status.runsOn) || t("chat.start.runsOn", { engine: ENGINES[status.kind] })}</span>;
}
