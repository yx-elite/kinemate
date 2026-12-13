"use client";

import { allowOrDeny, type MotionFile } from "@kinemate/schema";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { AGENT } from "@/lib/agent";
import { becauseText, changeLines } from "./change-words";
import type { Asked } from "./chat-items";
import { AllowOrDeny, OwnAnswer, Ticking, WorkingMark } from "./chat-steps";
import { OPEN } from "./prompt-bar";

/** How many cards show behind the front one, however many wait. */
const MOST_BEHIND = 2;
/** How far each card behind peeks out above the one in front, and how much smaller it is. */
const PEEK = 7;
const SHRINK = 0.05;
/** The `menu` corner: the strip behind keeps this much below its peek, so its round corners stay under the front card's. */
const CORNER = 12;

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
 * motion shows what it changes and why, with **Accept** and **Reject**. More than one
 * waits as a stack: the oldest in front, up to two more peeking out behind it, and "1 of 3" in its
 * corner. Answer one and the next comes forward. **Open the chat** opens the whole chat.
 */
export function AskStack({ waiting, chatStart, ...answers }: Props) {
  const still = useReducedMotion();
  const [front] = waiting;
  // A card that comes after an answered one comes forward from the stack; the first rises from the dock.
  const [seen, setSeen] = useState<{ key?: string; fromStack: boolean }>({ fromStack: false });
  if (front?.key !== seen.key) setSeen({ key: front?.key, fromStack: seen.key !== undefined && front !== undefined });
  const { fromStack } = seen;
  if (!front) return null;
  const behind = Math.min(waiting.length - 1, MOST_BEHIND);
  return (
    <div className="pointer-events-auto relative w-[420px] max-w-full" style={{ paddingTop: behind * PEEK }}>
      <div className="relative">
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
              style={{ clipPath: `inset(0 0 calc(100% - ${depth * PEEK + CORNER}px) 0)` }}
              className="menu absolute inset-0 origin-top"
            />
          );
        })}
        <AnimatePresence mode="popLayout" initial={!still}>
          <motion.div
            key={front.key}
            initial={fromStack ? { opacity: 0, y: -PEEK, scale: 1 - SHRINK } : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={still ? { duration: 0 } : OPEN}
            className="relative origin-top"
          >
            <AskCard item={front} place={waiting.length > 1 ? `1 of ${waiting.length}` : undefined} since={front.at === undefined ? undefined : chatStart + front.at * 1000} {...answers} />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/** The card in front: who asks and what kind, the words, the answers, then Skip and Open the chat at its foot. */
function AskCard({ item, place, since, motion, onAnswer, onPermit, onDecide, onOpen }: { item: Asked; place?: string; since?: number } & Omit<Props, "waiting" | "chatStart">) {
  const [sending, setSending] = useState(false);
  // An answered card still slides away for a moment: nothing in it can be read out or clicked then.
  const present = useIsPresent();
  const send = (answering: Promise<unknown>) => {
    setSending(true);
    answering.catch(() => setSending(false));
  };
  // A question that asks to allow one thing, such as a change to a step you approved, answers as a tool request does.
  const allows = item.kind === "question" && allowOrDeny(item.options);
  const question = item.kind === "question" && !allows;
  const tag = item.kind === "change" ? "Change" : question ? "Question" : allows ? "Approved step" : "Tool request";
  return (
    <section aria-label={item.kind === "change" ? `${AGENT} asks to change the motion` : `${AGENT} needs your answer`} aria-live="polite" inert={!present} aria-hidden={!present || undefined} className="menu flex flex-col px-card pt-4 text-[13px]">
      <div className="flex h-7 items-center gap-2 text-muted-foreground">
        <WorkingMark />
        <span>{AGENT} asks</span>
        <Tag>{tag}</Tag>
        <span className="ml-auto flex items-center gap-2 text-xs tabular-nums">
          {place && <span>{place}</span>}
          {place && since !== undefined && <span aria-hidden>·</span>}
          {since !== undefined && <Ticking from={since} />}
        </span>
      </div>
      <p className="mt-2 mb-3.5 text-[15px] font-medium leading-snug">
        {item.kind === "question" ? item.question : item.kind === "change" ? `${AGENT} wants to change the motion` : `${AGENT} asks first: ${item.words}`}
      </p>
      {item.kind === "change" ? (
        <div className="mb-3 flex flex-col gap-2">
          <ul className="-mt-1.5 flex flex-col gap-0.5 leading-snug">
            {changeLines(motion, item.steps, item.groups).map((line, at) => (
              <li key={at}>{line}</li>
            ))}
          </ul>
          {item.why && <p className="text-xs leading-5 text-muted-foreground">{becauseText(item.why)}</p>}
          <div className="flex flex-wrap gap-1.5 pt-1">
            <Button size="sm" disabled={sending} onClick={() => send(onDecide(item.id, true))}>
              Accept
            </Button>
            <Button variant="raised" size="sm" disabled={sending} onClick={() => send(onDecide(item.id, false))}>
              Reject
            </Button>
          </div>
        </div>
      ) : question ? (
        <div className="mb-3 flex flex-col gap-2">
          {item.options.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {item.options.map((option, index) => (
                <Button key={option} variant={index === 0 ? "default" : "raised"} size="sm" disabled={sending} className="h-auto min-h-7 py-1 text-left whitespace-normal" onClick={() => send(onAnswer(item.id, option))}>
                  {option}
                </Button>
              ))}
            </div>
          )}
          <OwnAnswer offered={item.options.length > 0} disabled={sending} onSend={(answer) => send(onAnswer(item.id, answer))} />
        </div>
      ) : (
        <AllowOrDeny className="mb-3" disabled={sending} onAnswer={(allow) => send(item.kind === "question" ? onAnswer(item.id, allow ? "Allow" : "Deny") : onPermit(item.id, allow))} />
      )}
      <div className="flex h-10 items-center border-t">
        {question && (
          <Button variant="link" size="sm" disabled={sending} className="-ml-2.5" onClick={() => send(onAnswer(item.id, null))}>
            Skip, use your best guess
          </Button>
        )}
        <Button variant="link" size="sm" className="-mr-2.5 ml-auto" onClick={onOpen}>
          Open the chat
        </Button>
      </div>
    </section>
  );
}
