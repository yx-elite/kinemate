"use client";

import type { ProposalListed } from "@kinemate/schema";
import { cn } from "cn";
import { Box, Check, Eye, HandHelping, Hand, Search, ScanSearch, Send, Sparkle, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { secondsText } from "@/lib/run-text";
import type { ChatItem } from "./chat-items";
import { ProposalView, type Shown } from "./proposal-view";
import { AGENT } from "@/lib/agent";

type Tool = Extract<ChatItem, { kind: "tool" }>;

/** Kinora works: a small grid in the main colour, its cells lighting up in a wave. */
export function WorkingMark({ className }: { className?: string }) {
  return (
    <span role="img" aria-label="Working" className={cn("inline-grid shrink-0 grid-cols-3 gap-[1.5px]", className)}>
      {Array.from({ length: 9 }, (_, cell) => (
        <i key={cell} className="size-[3px] bg-primary opacity-[0.18] motion-safe:animate-cell" style={{ animationDelay: `${((cell % 3) + Math.floor(cell / 3)) * 120}ms` }} />
      ))}
    </span>
  );
}

/** Seconds since this showed, ticking every tenth of a second. */
function useTicking() {
  const [started] = useState(Date.now);
  const [now, setNow] = useState(started);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);
  return (now - started) / 1000;
}

/** What you asked Kinora, on the right of the chat. */
export function YouSaid({ text }: { text: string }) {
  return <p className="bubble ml-auto max-w-[86%] px-2.5 py-1.5 text-[13px] leading-snug whitespace-pre-wrap">{text || "Find what moves."}</p>;
}

/** Kinora thinks between two steps: a light sweeps across the word, and the seconds count up. */
export function Thinking({ words }: { words: string }) {
  const seconds = useTicking();
  return (
    <div className="flex h-7 items-center gap-2 px-1.5 text-[13px] text-muted-foreground">
      <Sparkle size={14} className="shrink-0 motion-safe:animate-pulse" />
      <span className="shimmer-text">{words}</span>
      <span className="tabular-nums">{secondsText(seconds)}</span>
    </div>
  );
}

/** The icon for a tool use, from its words. */
function ToolIcon({ words }: { words: string }) {
  const props = { size: 14, className: "relative shrink-0 text-muted-foreground" };
  if (words.startsWith("Searching")) return <Search {...props} />;
  if (words.startsWith("Looking at the parts in one place")) return <ScanSearch {...props} />;
  if (words.startsWith("Looking at the whole")) return <Box {...props} />;
  if (words.startsWith("Asking")) return <Hand {...props} />;
  if (words.startsWith("Handing in")) return <HandHelping {...props} />;
  return <Eye {...props} />;
}

type Props = {
  items: ChatItem[];
  /** Whether you can answer: you build the module and the run goes on. */
  live: boolean;
  onAnswer: (id: string, answer: string | null) => Promise<unknown>;
  onPermit: (id: string, allow: boolean) => Promise<unknown>;
  /** The tool row whose parts show in 3D, by its key. */
  focus: string | null;
  onTool: (tool: Tool) => void;
  proposals: ProposalListed[] | undefined;
  shown: string | null;
  onShow: (show: Shown) => void;
  /** What shows under the last row while Kinora works, such as "Thinking". None once it waits on you or has ended. */
  waiting?: string;
};

/**
 * The chat's rows: Kinora's words, each tool use in plain words with how long it took, Kinora's
 * questions and requests with buttons while you can answer, and what it handed in. A tool use that
 * looks at parts or at a space is a button: it shows them in 3D.
 */
export function ChatSteps({ items, live, onAnswer, onPermit, focus, onTool, proposals, shown, onShow, waiting }: Props) {
  return (
    <ol aria-label={`What ${AGENT} did`} className="flex flex-col gap-0.5">
      {items.map((item) => {
        switch (item.kind) {
          case "text":
            return (
              <li key={item.key} className="px-1.5 py-1.5 text-[13px] leading-relaxed whitespace-pre-wrap">
                {item.text}
              </li>
            );
          case "tool":
            return <ToolRow key={item.key} tool={item} focused={focus === item.key} onTool={onTool} />;
          case "question":
            return (
              <li key={item.key} className="py-1">
                <QuestionCard question={item} live={live} onAnswer={onAnswer} />
              </li>
            );
          case "permission":
            return (
              <li key={item.key} className="py-1">
                <PermissionCard permission={item} live={live} onPermit={onPermit} />
              </li>
            );
          case "proposal": {
            const found = proposals?.find((proposal) => proposal.id === item.proposal);
            return (
              <li key={item.key} className="py-1">
                <div className="pane overflow-hidden">
                  <p className="flex h-9 items-center gap-2 border-b px-3 text-[13px] font-medium">
                    <HandHelping size={14} className="text-muted-foreground" />
                    What moves
                  </p>
                  {found ? <ProposalView proposal={found} shown={shown} onShow={onShow} /> : <p className="px-3 py-2 text-[13px] text-muted-foreground">Saved as {item.proposal}.</p>}
                </div>
              </li>
            );
          }
        }
      })}
      {waiting && (
        <li key={`waiting-${items.length}`}>
          <Thinking words={waiting} />
        </li>
      )}
    </ol>
  );
}

/**
 * One tool use. While it runs, a fill wipes slowly across the row and its seconds count up. Then it
 * shows how long it took, with a check, or a cross in red when it failed.
 */
function ToolRow({ tool, focused, onTool }: { tool: Tool; focused: boolean; onTool: (tool: Tool) => void }) {
  const running = tool.state === "running";
  const failed = tool.state === "failed";
  const words = (
    <>
      {running && <Wipe />}
      <ToolIcon words={tool.words} />
      <span className="relative truncate">{tool.words}</span>
      <span className={cn("relative ml-auto flex shrink-0 items-center gap-1.5 pl-2 text-xs tabular-nums", failed ? "text-bad" : "text-muted-foreground")}>
        {running ? <RunningFor /> : tool.seconds !== undefined && secondsText(tool.seconds)}
        {!running && (failed ? <X size={13} aria-label="Failed" /> : <Check size={13} aria-label="Done" />)}
      </span>
    </>
  );
  const looks = tool.paths.length > 0 || tool.box !== undefined;
  return (
    <li data-chat-key={tool.key} className="flex h-7 items-center">
      {looks ? (
        <Button variant="quiet" size="sm" aria-pressed={focused} title={`${tool.words}: show in 3D`} className="relative min-w-0 flex-1 justify-start gap-2 overflow-hidden pl-1.5 font-normal text-foreground" onClick={() => onTool(tool)}>
          {words}
        </Button>
      ) : (
        <div className="relative flex h-7 min-w-0 flex-1 items-center gap-2 overflow-hidden px-1.5 text-[13px]">{words}</div>
      )}
    </li>
  );
}

function RunningFor() {
  return <>{secondsText(useTicking())}</>;
}

/** The slow fill behind a tool use that runs: most of the way in the first seconds, then it waits for the end. */
function Wipe() {
  const still = useReducedMotion();
  if (still) return null;
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none absolute inset-0 origin-left bg-(--km-hover)"
      initial={{ scaleX: 0 }}
      animate={{ scaleX: 0.92 }}
      transition={{ duration: 6, ease: [0.2, 0.6, 0.3, 1] }}
    />
  );
}

/** A question from Kinora: its options as buttons, a box for your own answer, and "use your best guess". */
function QuestionCard({ question, live, onAnswer }: { question: Extract<ChatItem, { kind: "question" }>; live: boolean; onAnswer: Props["onAnswer"] }) {
  const [own, setOwn] = useState("");
  const [sending, setSending] = useState(false);
  const waiting = question.answer === undefined;
  const send = (answer: string | null) => {
    setSending(true);
    onAnswer(question.id, answer).finally(() => setSending(false));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (own.trim()) send(own.trim());
  };
  return (
    <section aria-label={`${AGENT} asks`} className="pane flex flex-col gap-2.5 p-3 text-[13px]">
      <p className="font-medium leading-snug">{question.question}</p>
      {waiting && live && (
        <>
          {question.options.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {question.options.map((option) => (
                <Button key={option} variant="raised" size="sm" disabled={sending} className="h-auto min-h-7 py-1 text-left whitespace-normal" onClick={() => send(option)}>
                  {option}
                </Button>
              ))}
            </div>
          )}
          <form onSubmit={submit} className="flex gap-1.5">
            <Input aria-label="Your own answer" placeholder="Or say it in your words" maxLength={2000} value={own} onChange={(event) => setOwn(event.target.value)} disabled={sending} className="h-7" />
            <Button type="submit" size="icon-sm" aria-label="Send your answer" disabled={sending || !own.trim()}>
              <Send size={14} />
            </Button>
          </form>
          <Button variant="link" size="sm" disabled={sending} className="-ml-0.5 self-start px-0.5" onClick={() => send(null)}>
            Skip, use your best guess
          </Button>
        </>
      )}
      {waiting && !live && <p className="text-muted-foreground">Waiting for the builder to answer.</p>}
      {!waiting && <p className="text-muted-foreground">{question.answer === null ? `No answer: ${AGENT} goes with its best evidence.` : `You: ${question.answer}`}</p>}
    </section>
  );
}

/** Kinora asks before a tool use: one its tool box doesn't cover, or any while you chose Ask first. Allow is the main button. */
function PermissionCard({ permission, live, onPermit }: { permission: Extract<ChatItem, { kind: "permission" }>; live: boolean; onPermit: Props["onPermit"] }) {
  const [sending, setSending] = useState(false);
  const answer = (allow: boolean) => {
    setSending(true);
    onPermit(permission.id, allow).finally(() => setSending(false));
  };
  return (
    <section aria-label={`${AGENT} asks first`} className="pane flex flex-col gap-2.5 p-3 text-[13px]">
      <p className="leading-snug">
        {AGENT} asks first: <span className="font-medium">{permission.words}</span>
      </p>
      {permission.allow === undefined && live && (
        <div className="flex gap-1.5">
          <Button size="sm" disabled={sending} onClick={() => answer(true)}>
            Allow
          </Button>
          <Button variant="raised" size="sm" disabled={sending} onClick={() => answer(false)}>
            Deny
          </Button>
        </div>
      )}
      {permission.allow === undefined && !live && <p className="text-muted-foreground">Waiting for the builder.</p>}
      {permission.allow !== undefined && <p className="text-muted-foreground">{permission.allow ? "You allowed it." : "You denied it."}</p>}
    </section>
  );
}
