"use client";

import { t } from "@kinemate/words";
import { cn } from "cn";
import { Check, ChevronLeft, Send } from "lucide-react";
import { type FormEvent, type ReactNode, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Tag } from "@/components/tag";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { ChatItem } from "./chat-items";

export type Question = Pick<Extract<ChatItem, { kind: "question" }>, "id" | "keptAs" | "question" | "options" | "several" | "recommended" | "set">;

/**
 * The part of the card on the stage that scrolls when the card has no room for all of it: the card's
 * title and its buttons stand outside, so they are always in sight. It is as wide as the card, so
 * the bar floats at the card's edge and no button's edge is cut off.
 */
export function CardScroll({ children }: { children: ReactNode }) {
  return (
    <ScrollArea fade className="-mx-card -my-1" viewportClassName="flex flex-col gap-2 px-card py-1">
      {children}
    </ScrollArea>
  );
}

/** Says in a toast why your answer, Accept or Reject didn't reach the builder, so you can send it again. */
export const sayWhyNotSent = (failed: unknown) => toast.error(failed instanceof Error ? failed.message : t("chat.ask.notSent"));

/** What you gave to one question so far: the options you ticked, your own words, or that you skipped it. */
type Draft = { ticked: readonly string[]; own: string; skipped?: boolean };
const NO_DRAFT: Draft = { ticked: [], own: "" };

/**
 * What you did with Kinora's questions before you sent it: your ticks and words by question, and where
 * you are in questions asked together. The chat and the card on the dock show the same question, so
 * both read it here: open or close the chat, and it is all still there.
 */
const kept = { values: new Map<string, unknown>(), watching: new Set<() => void>() };
const watchKept = (changed: () => void) => {
  kept.watching.add(changed);
  return () => void kept.watching.delete(changed);
};
const keep = (key: string, value: unknown) => {
  kept.values.set(key, value);
  for (const changed of kept.watching) changed();
};
const forget = (key: string) => void kept.values.delete(key);

/** `start` must be the same value each time, such as a constant. */
function useKeptHere<T>(key: string, start: T): [T, (next: T) => void] {
  const value = useSyncExternalStore(watchKept, () => (kept.values.has(key) ? (kept.values.get(key) as T) : start), () => start);
  return [value, (next) => keep(key, next)];
}

const draftKey = ({ keptAs }: Question) => `draft:${keptAs}`;
const draftOf = (question: Question) => (kept.values.get(draftKey(question)) as Draft | undefined) ?? NO_DRAFT;

/** Several answers as one, in words for Kinora and for the chat. */
const ANSWERS_BETWEEN = "; ";

/** Your answer in words: the options in the order Kinora gave them, then your own words. Null when you gave none. */
function answerOf(question: Question, { ticked, own }: Draft) {
  const answers = [...question.options.filter((option) => ticked.includes(option)), ...(own.trim() ? [own.trim()] : [])];
  return answers.length > 0 ? answers.join(ANSWERS_BETWEEN) : null;
}

/**
 * Options you mark before you send: boxes you tick when several can be true, or rounds of which one
 * is chosen. What Kinora would pick itself is marked.
 */
function Picks({ question, draft, disabled, onDraft, onPicked }: { question: Question; draft: Draft; disabled: boolean; onDraft: (draft: Draft) => void; onPicked?: () => void }) {
  const { options, several, recommended = [] } = question;
  const pick = (option: string, on: boolean) => {
    if (several) return onDraft({ own: draft.own, ticked: on ? draft.ticked.filter((one) => one !== option) : [...draft.ticked, option] });
    onDraft({ own: "", ticked: [option] });
    onPicked?.();
  };
  if (options.length === 0) return null;
  return (
    <>
      {several && <p className="text-xs text-muted-foreground">{t("chat.ask.several")}</p>}
      <ul aria-label={t("chat.ask.options")} className="-mx-1 flex flex-col gap-0.5">
        {options.map((option) => {
          const on = draft.ticked.includes(option);
          return (
            <li key={option}>
              <Button type="button" variant="quiet" size="sm" aria-pressed={on} disabled={disabled} className="h-auto min-h-8 w-full justify-start gap-2.5 py-1.5 text-left font-normal whitespace-normal text-foreground" onClick={() => pick(option, on)}>
                {several ? <Tick on={on} /> : <Radio on={on} />}
                <span className="min-w-0 flex-1">{option}</span>
                {recommended.includes(option) && <Tag className="shrink-0">{t("chat.ask.recommended")}</Tag>}
              </Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** A box you tick with others: a check in it once ticked. */
function Tick({ on }: { on: boolean }) {
  return (
    <span aria-hidden data-on={on ? "" : undefined} className="tick">
      {on && <Check strokeWidth={3} className="size-3!" />}
    </span>
  );
}

/** A round you choose one of: a ring, with a full dot in it once chosen. */
export function Radio({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={cn("grid size-4 shrink-0 place-items-center rounded-full border-[1.5px]", on ? "border-foreground" : "border-muted-foreground")}>
      {on && <span className="size-2 rounded-full bg-foreground" />}
    </span>
  );
}

/** The box for your own words. With several answers they add to your ticks; with one they take the place of the option. */
function OwnWords({ question, draft, disabled, onDraft }: { question: Question; draft: Draft; disabled: boolean; onDraft: (draft: Draft) => void }) {
  const placeholder = t(question.several ? "chat.ask.ownHint.add" : question.options.length > 0 ? "chat.ask.ownHint.beside" : "chat.ask.ownHint.alone");
  return <Input aria-label={t("chat.ask.own")} placeholder={placeholder} maxLength={2000} value={draft.own} onChange={(event) => onDraft({ own: event.target.value, ticked: question.several ? draft.ticked : [] })} disabled={disabled} className="h-7 min-h-7" />;
}

/**
 * The answers to one question: its options, and a box for your own words. With one answer to give, a
 * click on an option sends it. With several, you tick all that apply, add words if you like, and send
 * them together. On the card on the stage, `lead` is the question itself, which scrolls with the options.
 */
export function Answers({ question, disabled, onSend, lead }: { question: Question; disabled: boolean; onSend: (answer: string) => void; lead?: ReactNode }) {
  const { options, recommended = [] } = question;
  const [draft, setDraft] = useKeptHere(draftKey(question), NO_DRAFT);
  const offer = (offered: ReactNode) => (lead ? <CardScroll>{lead}{offered}</CardScroll> : offered);
  if (!question.several)
    return (
      <>
        {offer(
          options.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {options.map((option) => {
                const pick = recommended.includes(option);
                return (
                  <Button key={option} variant={pick ? "default" : "raised"} size="sm" disabled={disabled} className="h-auto min-h-7 max-w-full py-1 text-left leading-5 whitespace-normal" onClick={() => onSend(option)}>
                    <span>
                      {option}
                      {pick && <span className="font-normal opacity-70"> · {t("chat.ask.recommended")}</span>}
                    </span>
                  </Button>
                );
              })}
            </div>
          ),
        )}
        <OwnAnswer offered={options.length > 0} disabled={disabled} onSend={onSend} />
      </>
    );
  const answer = answerOf(question, draft);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (answer === null) return;
    onSend(answer);
    forget(draftKey(question));
  };
  const count = draft.ticked.length + (draft.own.trim() ? 1 : 0);
  return (
    <form onSubmit={submit} className="flex min-h-0 flex-col gap-2">
      {offer(<Picks question={question} draft={draft} disabled={disabled} onDraft={setDraft} />)}
      <div className="flex gap-1.5">
        <OwnWords question={question} draft={draft} disabled={disabled} onDraft={setDraft} />
        <Button type="submit" size="sm" disabled={disabled || answer === null} className="tabular-nums">
          {t("chat.ask.send", { count: Math.max(1, count) })}
        </Button>
      </div>
    </form>
  );
}

function OwnAnswer({ offered, disabled, onSend }: { offered: boolean; disabled: boolean; onSend: (answer: string) => void }) {
  const [own, setOwn] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (own.trim()) onSend(own.trim());
  };
  return (
    <form onSubmit={submit} className="flex gap-1.5">
      <Input aria-label={t("chat.ask.own")} placeholder={t(offered ? "chat.ask.ownHint.beside" : "chat.ask.ownHint.alone")} maxLength={2000} value={own} onChange={(event) => setOwn(event.target.value)} disabled={disabled} className="h-7" />
      <Button type="submit" size="icon-sm" aria-label={t("chat.ask.sendOwn")} disabled={disabled || !own.trim()}>
        <Send />
      </Button>
    </form>
  );
}

/** The questions of one set that still wait, in Kinora's order. Empty for a question asked alone. */
export function setOf(question: Question, all: readonly ChatItem[]): Question[] {
  const id = question.set?.id;
  if (id === undefined) return [];
  return all.filter((item) => item.kind === "question" && item.set?.id === id && item.answer === undefined && !item.over).sort((one, other) => (one.kind === "question" && other.kind === "question" ? (one.set?.place ?? 0) - (other.set?.place ?? 0) : 0)) as Question[];
}

/**
 * Questions Kinora asked in one go, one at a time: answer or skip one to reach the next, go **Back**
 * to change an answer, and send them all together at the last one. Nothing reaches Kinora before
 * that, so every answer can still change.
 */
export function QuestionSet({ questions, onAnswer, big }: { questions: readonly Question[]; onAnswer: (id: string, answer: string | null) => Promise<unknown>; big?: boolean }) {
  const set = questions[0].set?.id ?? questions[0].id;
  const [at, setAt] = useKeptHere(`at:${set}`, 0);
  const [sending, setSending] = useKeptHere(`sending:${set}`, false);
  const index = Math.min(at, questions.length - 1);
  const question = questions[index];
  const [draft, setDraft] = useKeptHere(draftKey(question), NO_DRAFT);
  // They come in one after the other, and are answered in order: the ones after the first here all still wait.
  const all = questions[0].set ? questions[0].set.of - questions[0].set.place : questions.length;
  const last = index === all - 1;
  const done = (one: Question, given: Draft) => given.skipped === true || answerOf(one, given) !== null;
  // The one in front reads its draft as it changes; the others changed before, and are read where they are kept.
  const ready = done(question, draft) && (!last || questions.every((one) => one.id === question.id || done(one, draftOf(one))));

  const send = async () => {
    setSending(true);
    try {
      // Each answer makes its question leave this list, so the list is read once, before the first goes.
      for (const one of [...questions]) {
        await onAnswer(one.id, answerOf(one, one.id === question.id ? draft : draftOf(one)));
        forget(draftKey(one));
      }
      forget(`at:${set}`);
    } catch (failed) {
      sayWhyNotSent(failed);
    } finally {
      setSending(false);
    }
  };
  const next = () => (last ? void send() : setAt(index + 1));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready && !sending) next();
  };
  const skip = () => {
    setDraft({ ticked: [], own: "", skipped: true });
    if (!last) setAt(index + 1);
  };
  const asked = (
    <>
      <p className={cn("font-medium leading-snug", big && "text-[15px]")}>{question.question}</p>
      <Picks question={question} draft={draft} disabled={sending} onDraft={setDraft} onPicked={last ? undefined : () => setAt(index + 1)} />
    </>
  );
  return (
    <form onSubmit={submit} className="flex min-h-0 flex-col gap-2.5">
      <div className="flex min-h-0 flex-col gap-2">
        {/* Another question starts at its top again. */}
        {big ? <CardScroll key={question.id}>{asked}</CardScroll> : asked}
        <OwnWords question={question} draft={draft} disabled={sending} onDraft={setDraft} />
        {draft.skipped && <p className="text-xs text-muted-foreground">{t("chat.ask.skipped")}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button type="button" variant="raised" size="sm" disabled={index === 0 || sending} onClick={() => setAt(index - 1)}>
          <ChevronLeft />
          {t("common.back")}
        </Button>
        <span className="text-xs text-muted-foreground tabular-nums">
          {t("chat.ask.place", { place: index + 1, all })}
        </span>
        <span className="ml-auto flex items-center">
          {/* Under it, so it never lies on the question. */}
          <Tip label={t("chat.ask.skipGuess")} side="bottom">
            <Button type="button" variant="link" size="sm" disabled={sending} onClick={skip}>
              {t("chat.ask.skip")}
            </Button>
          </Tip>
          <Button type="submit" size="sm" disabled={!ready || sending}>
            {t(last ? "chat.ask.sendAll" : "chat.ask.next")}
          </Button>
        </span>
      </div>
    </form>
  );
}
