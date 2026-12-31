"use client";

import { allowOrDeny, type MotionFile } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { cn } from "cn";
import { MessagesSquare } from "lucide-react";
import { useState } from "react";
import { Tag } from "@/components/tag";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { useShotNames } from "@/components/tour/suggested-tour";
import { asksText, askText } from "./change-words";
import type { Asked } from "./chat-items";
import { Answers, CardScroll, type Question, QuestionSet, sayWhyNotSent, setOf } from "./answers";
import { ALLOW, AllowOrDeny, ChangeAsk, DENY, Ticking, WorkingMark } from "./chat-steps";
import { CORNER_WIDE, OPEN } from "./prompt-bar";

/** How many cards show behind the front one, however many wait. */
const MOST_BEHIND = 2;
/** How far each card behind peeks out above the one in front, and how much smaller it is. */
const PEEK = 7;
const SHRINK = 0.05;
/** A card's corner, as the dock's bar has once it opens wide. The strip behind keeps this much below its peek, so its round corners stay under the front card's. */
const CORNER = CORNER_WIDE;
/** What Kinora asks, on the card. */
const ASKED = "text-[15px] font-medium leading-snug";

type Props = {
  /** What Kinora waits on, oldest first. The oldest is in front. */
  waiting: readonly Asked[];
  /** What moves on the timeline now, to name what a change touches. */
  motion: MotionFile | null;
  /** When the chat started, in milliseconds since 1970, for how long each request has waited. */
  chatStart: number;
  onAnswer: (id: string, answer: string | null) => Promise<unknown>;
  onPermit: (id: string, allow: boolean) => Promise<unknown>;
  onDecide: (id: string, accept: boolean) => Promise<unknown>;
  onOpen: () => void;
};

/**
 * What Kinora waits on while the chat is shut: a card that rises from the dock, frosted like the
 * other cards on the stage, so you can answer
 * without opening the chat. A question shows its options and a box for your own words, with
 * **Skip, use your best guess**; a request to use a tool shows **Allow** and **Deny**; a change to the
 * motion or the tour shows what it changes and why, with **Accept** and **Reject**. More than one
 * waits as a stack: the oldest in front, up to two more peeking out behind it, and "1 of 3" in its
 * corner. Answer one and the next comes forward. **Open the chat** opens the whole chat. A card is never
 * higher than its place on the stage: what it says scrolls, and its title and its buttons stay in sight.
 */
export function AskStack({ waiting, chatStart, ...answers }: Props) {
  const still = useReducedMotion();
  // Questions asked together wait as one card: you answer them in a row on it.
  const cards = waiting.filter((item) => item.kind !== "question" || setOf(item, waiting)[0]?.id === item.id || item.set === undefined);
  const [front] = cards;
  // A set keeps one card while its answers go out one by one, so it leaves once, not once per question.
  const frontKey = front?.kind === "question" && front.set ? `set:${front.set.id}` : front?.key;
  // A card that comes after an answered one comes forward from the stack; the first rises from the dock.
  const [seen, setSeen] = useState<{ key?: string; fromStack: boolean }>({ fromStack: false });
  if (frontKey !== seen.key) setSeen({ key: frontKey, fromStack: seen.key !== undefined && front !== undefined });
  const { fromStack } = seen;
  if (!front) return null;
  const behind = Math.min(cards.length - 1, MOST_BEHIND);
  return (
    <div className="pointer-events-auto relative flex min-h-0 w-[420px] max-w-full flex-col" style={{ paddingTop: behind * PEEK }}>
      <div className="relative flex min-h-0 flex-col">
        {Array.from({ length: behind }, (_, index) => {
          const depth = behind - index;
          return (
            <motion.div
              key={depth}
              aria-hidden
              initial={false}
              animate={{ y: -depth * PEEK, scale: 1 - depth * SHRINK, opacity: 1 - depth * 0.2 }}
              transition={still ? { duration: 0 } : OPEN}
              // The cards are see-through, so each one behind shows only the strip that peeks out above the front.
              style={{ borderRadius: CORNER, clipPath: `inset(0 0 calc(100% - ${depth * PEEK + CORNER}px) 0)` }}
              className="menu absolute inset-0 origin-top"
            />
          );
        })}
        <AnimatePresence mode="popLayout" initial={!still}>
          <motion.div
            key={frontKey}
            initial={fromStack ? { opacity: 0, y: -PEEK, scale: 1 - SHRINK } : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={still ? { duration: 0 } : OPEN}
            // The frosted card itself fades: inside a box that fades, a card can't blur what is behind it, and would start clear.
            style={{ borderRadius: CORNER }}
            className="menu relative flex min-h-0 origin-top flex-col"
          >
            <AskCard item={front} together={front.kind === "question" ? setOf(front, waiting) : []} place={cards.length > 1 ? t("chat.ask.place", { place: 1, all: cards.length }) : undefined} since={front.at === undefined ? undefined : chatStart + front.at * 1000} {...answers} />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/** The card in front: who asks and what kind, the words, the answers, and Skip at its foot. Open the chat is the icon at its top right. */
function AskCard({ item, together, place, since, motion, onAnswer, onPermit, onDecide, onOpen }: { item: Asked; together: readonly Question[]; place?: string; since?: number } & Omit<Props, "waiting" | "chatStart">) {
  const [sending, setSending] = useState(false);
  const names = useShotNames(motion, item.kind === "change" ? item.tour : "");
  // An answered card still slides away for a moment: nothing in it can be read out or clicked then.
  const present = useIsPresent();
  const send = (answering: Promise<unknown>) => {
    setSending(true);
    answering.catch((failed: unknown) => {
      setSending(false);
      sayWhyNotSent(failed);
    });
  };
  // A question that asks to allow one thing, such as a change to a step you approved, answers as a tool request does.
  const allows = item.kind === "question" && allowOrDeny(item.options);
  const question = item.kind === "question" && !allows;
  const set = together.length > 0;
  const tag = item.kind === "change" ? "change" : set ? "questions" : question ? "question" : allows ? "approvedStep" : "toolRequest";
  return (
    <section data-guide={item.kind === "question" ? "question" : undefined} aria-label={item.kind === "change" ? asksText(item) : t("chat.ask.needsAnswer")} aria-live="polite" inert={!present} aria-hidden={!present || undefined} className={cn("flex min-h-0 flex-col px-card pt-4 text-(length:--fs-name)", !question && "pb-1")}>
      <div className="flex h-7 shrink-0 items-center gap-2 text-muted-foreground">
        <WorkingMark />
        <span>{t("chat.ask.asks")}</span>
        <Tag>{t(`chat.ask.kinds.${tag}`)}</Tag>
        <span className="ml-auto flex items-center gap-2 text-xs tabular-nums">
          {place && <span>{place}</span>}
          {place && since !== undefined && <span aria-hidden>·</span>}
          {since !== undefined && <Ticking from={since} />}
          <Tip label={t("chat.open")}>
            <Button variant="quiet" size="icon-sm" aria-label={t("chat.open")} className="-mr-1.5" onClick={onOpen}>
              <MessagesSquare size={16} />
            </Button>
          </Tip>
        </span>
      </div>
      {set ? (
        <div className="mt-2 mb-4 flex min-h-0 flex-col">
          <QuestionSet questions={together} onAnswer={onAnswer} big />
        </div>
      ) : item.kind === "change" ? (
        <div className="mt-2 mb-3 flex min-h-0 flex-col gap-2">
          <p className={cn(ASKED, "shrink-0")}>{askText(item, names).headline}</p>
          <ChangeAsk change={item} motion={motion} disabled={sending} onDecide={(accept) => send(onDecide(item.id, accept))} onCard />
        </div>
      ) : question ? (
        <div className="mt-2 mb-3 flex min-h-0 flex-col gap-2">
          <Answers question={item} lead={<p className={cn(ASKED, "mb-1.5")}>{item.question}</p>} disabled={sending} onSend={(answer) => send(onAnswer(item.id, answer))} />
        </div>
      ) : (
        <div className="mt-2 mb-3 flex min-h-0 flex-col gap-3.5">
          <CardScroll>
            <p className={ASKED}>{item.kind === "question" ? item.question : t("chat.ask.asksFirstWhat", { what: item.words })}</p>
          </CardScroll>
          <AllowOrDeny disabled={sending} onAnswer={(allow) => send(item.kind === "question" ? onAnswer(item.id, allow ? ALLOW : DENY) : onPermit(item.id, allow))} />
        </div>
      )}
      {question && !set && (
        <div className="flex h-10 shrink-0 items-center border-t">
          <Button variant="link" size="sm" disabled={sending} className="-ml-2.5" onClick={() => send(onAnswer(item.id, null))}>
            {t("chat.ask.skipGuess")}
          </Button>
        </div>
      )}
    </section>
  );
}
