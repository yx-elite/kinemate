"use client";

import { allowOrDeny, type ProposalListed } from "@kinemate/schema";
import { cn } from "cn";
import { Box, Check, Eye, Globe, HandHelping, Hand, Pencil, Search, ScanSearch, Send, Sparkle, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type FormEvent, type KeyboardEvent, type ReactNode, useEffect, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { Tool as Tip } from "@/components/model/stage-tools";
import { timeText } from "@/components/settings/plan-limits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { secondsText } from "@/lib/run-text";
import { askedText, type ChatItem } from "./chat-items";
import { ProposalView, type Shown } from "./proposal-view";
import { RichText } from "./rich-text";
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

/** Seconds since `from`, in milliseconds since 1970, counting up. */
export function Ticking({ from }: { from: number }) {
  const now = useNow();
  return <>{secondsText(Math.max(0, (now - from) / 1000))}</>;
}

/** Ticks every second, for a clock that counts up. */
function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** What you asked Kinora, on the right of the chat. */
export function YouSaid({ message, find }: { message: string; find: boolean }) {
  return <p className="bubble ml-auto max-w-[86%] px-2.5 py-1.5 text-[13px] leading-snug whitespace-pre-wrap">{askedText(message, find)}</p>;
}

/** A message's quiet buttons: 18 px with 12 px icons, small beside the words so they never crowd them. */
const ACTION = "size-[18px] [&_svg]:size-3!";

/**
 * The small row under a message: when it was sent, then its buttons. It shows while you point at the
 * message or move into it with the keyboard, and fades.
 */
function MessageActions({ end, at, children }: { end?: boolean; at?: number; children: ReactNode }) {
  return (
    <div className={cn("flex h-6 items-center gap-px opacity-0 transition-opacity duration-150 group-hover/message:opacity-100 group-focus-within/message:opacity-100 motion-reduce:transition-none", end ? "flex-row-reverse" : "-ml-1")}>
      {children}
      {at !== undefined && <time dateTime={new Date(at).toISOString()} className="px-1 text-[11px] text-muted-foreground tabular-nums">{timeText(new Date(at))}</time>}
    </div>
  );
}

/**
 * What you sent, with Copy and Edit. Editing turns the bubble into a box with your words: Enter or
 * Send rewinds the chat to this message and sends it again, so the messages after it are gone, and
 * Kinora stops first if it still works. Escape or Cancel puts the bubble back.
 */
function YourMessage({ item, at, onEdit }: { item: Extract<ChatItem, { kind: "you" }>; at?: number; onEdit?: (item: Extract<ChatItem, { kind: "you" }>, message: string) => void }) {
  const [editing, setEditing] = useState<string>();
  const shown = askedText(item.message, item.find);
  if (editing !== undefined && onEdit) {
    const send = () => {
      const words = editing.trim();
      if (!words && !item.find) return;
      onEdit(item, words);
      setEditing(undefined);
    };
    const keys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setEditing(undefined);
      }
      if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
        event.preventDefault();
        send();
      }
    };
    return (
      <div ref={(box) => box?.scrollIntoView({ block: "nearest" })} className="ml-auto flex w-[86%] scroll-mb-10 flex-col gap-1.5 py-1">
        <textarea
          aria-label="Edit your message"
          autoFocus
          rows={3}
          value={editing}
          onChange={(event) => setEditing(event.target.value)}
          onKeyDown={keys}
          onFocus={(event) => event.currentTarget.setSelectionRange(event.currentTarget.value.length, event.currentTarget.value.length)}
          className="field min-h-16 resize-none px-2.5 py-1.5 text-[13px] leading-snug"
        />
        <p className="text-xs text-muted-foreground">Kinora answers again from here. Later messages are removed.</p>
        <div className="flex justify-end gap-1.5">
          <Button variant="raised" size="sm" onClick={() => setEditing(undefined)}>
            Cancel
          </Button>
          <Button size="sm" aria-label="Send the edited message" disabled={!editing.trim() && !item.find} onClick={send}>
            Send
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="group/message flex flex-col items-end py-1">
      <YouSaid message={item.message} find={item.find} />
      <MessageActions end at={at}>
        {onEdit && (
          <Tip label="Edit" render={<Button variant="quiet" size="icon-sm" className={ACTION} onClick={() => setEditing(item.message)} />}>
            <Pencil />
          </Tip>
        )}
        <CopyButton text={shown} tip className={ACTION} />
      </MessageActions>
    </div>
  );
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
  // The web: a search, or a page read from a site, such as "Reading example.com".
  if (words.startsWith("Searching the web") || words.startsWith("Reading ")) return <Globe {...props} />;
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
  /** Rewinds the chat to what you sent in a turn and sends it again, edited. Undefined while you can't: you don't build, or a message is on its way. */
  onEdit?: (item: Extract<ChatItem, { kind: "you" }>, message: string) => void;
  /** When the chat started, in ms, so each message shows its time. */
  startedAt?: number;
};

/**
 * The chat's rows: Kinora's words, each tool use in plain words with how long it took, Kinora's
 * questions and requests with buttons while you can answer, and what it handed in. A tool use that
 * looks at parts or at a space is a button: it shows them in 3D.
 */
export function ChatSteps({ items, live, onAnswer, onPermit, focus, onTool, proposals, shown, onShow, waiting, onEdit, startedAt }: Props) {
  const sentAt = (item: ChatItem) => (startedAt === undefined ? undefined : startedAt + (item.at ?? 0) * 1000);
  return (
    <ol aria-label={`What ${AGENT} did`} className="flex flex-col gap-0.5">
      {items.map((item) => {
        switch (item.kind) {
          case "you":
            return (
              <li key={item.key}>
                <YourMessage item={item} at={sentAt(item)} onEdit={onEdit} />
              </li>
            );
          case "text":
            return (
              <li key={item.key} className="group/message px-1.5 pt-1.5">
                <RichText text={item.text} />
                <MessageActions at={sentAt(item)}>
                  <CopyButton text={item.text} tip className={ACTION} />
                </MessageActions>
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
 * shows how long it took, with a check, or a cross in red when it failed. A failed one says why under
 * it, in the tool's words, such as what Kinemate's check refused: Kinora reads the same words and
 * usually fixes it at once.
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
    <li data-chat-key={tool.key} className="flex flex-col">
      <div className="flex h-7 items-center">
      {looks ? (
        <Button variant="quiet" size="sm" aria-pressed={focused} title={`${tool.words}: show in 3D`} className="relative min-w-0 flex-1 justify-start gap-2 overflow-hidden pl-1.5 font-normal text-foreground" onClick={() => onTool(tool)}>
          {words}
        </Button>
      ) : (
        <div className="relative flex h-7 min-w-0 flex-1 items-center gap-2 overflow-hidden px-1.5 text-[13px]">{words}</div>
      )}
      </div>
      {failed && tool.why && <p className="mb-1 ml-7 line-clamp-4 text-xs leading-5 whitespace-pre-line text-muted-foreground">{tool.why}</p>}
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

/**
 * A question from Kinora: its options as buttons, a box for your own answer, and "use your best
 * guess". A question that asks you to allow one thing, such as a change to a step you approved,
 * shows only Allow and Deny, as a request to use a tool does.
 */
function QuestionCard({ question, live, onAnswer }: { question: Extract<ChatItem, { kind: "question" }>; live: boolean; onAnswer: Props["onAnswer"] }) {
  const [sending, setSending] = useState(false);
  const waiting = question.answer === undefined;
  const send = (answer: string | null) => {
    setSending(true);
    onAnswer(question.id, answer).finally(() => setSending(false));
  };
  if (allowOrDeny(question.options))
    return (
      <section aria-label={`${AGENT} asks first`} className="pane-inset flex flex-col gap-2.5 p-3 text-[13px]">
        <p className="leading-snug font-medium">{question.question}</p>
        {waiting && live && <AllowOrDeny disabled={sending} onAnswer={(allow) => send(allow ? "Allow" : "Deny")} />}
        {waiting && !live && <p className="text-muted-foreground">Waiting for the builder.</p>}
        {!waiting && <p className="text-muted-foreground">{question.answer === "Allow" ? "You allowed it." : question.answer === "Deny" || question.answer === null ? "You denied it." : `You: ${question.answer}`}</p>}
      </section>
    );
  return (
    <section aria-label={`${AGENT} asks`} className="pane-inset flex flex-col gap-2.5 p-3 text-[13px]">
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
          <OwnAnswer offered={question.options.length > 0} disabled={sending} onSend={send} />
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

/** A box for your own answer to a question, in the chat and on the card that rises from the dock. */
export function OwnAnswer({ offered, disabled, onSend }: { offered: boolean; disabled: boolean; onSend: (answer: string) => void }) {
  const [own, setOwn] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (own.trim()) onSend(own.trim());
  };
  return (
    <form onSubmit={submit} className="flex gap-1.5">
      <Input aria-label="Your own answer" placeholder={offered ? "Or say it in your words" : "Your answer"} maxLength={2000} value={own} onChange={(event) => setOwn(event.target.value)} disabled={disabled} className="h-7" />
      <Button type="submit" size="icon-sm" aria-label="Send your answer" disabled={disabled || !own.trim()}>
        <Send size={14} />
      </Button>
    </form>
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
    <section aria-label={`${AGENT} asks first`} className="pane-inset flex flex-col gap-2.5 p-3 text-[13px]">
      <p className="leading-snug">
        {AGENT} asks first: <span className="font-medium">{permission.words}</span>
      </p>
      {permission.allow === undefined && live && <AllowOrDeny disabled={sending} onAnswer={answer} />}
      {permission.allow === undefined && !live && <p className="text-muted-foreground">Waiting for the builder.</p>}
      {permission.allow !== undefined && <p className="text-muted-foreground">{permission.allow ? "You allowed it." : "You denied it."}</p>}
    </section>
  );
}

/** Allow, the main button, and Deny: the answers to a request to use a tool or to change an approved step. */
export function AllowOrDeny({ disabled, onAnswer, className }: { disabled: boolean; onAnswer: (allow: boolean) => void; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      <Button size="sm" disabled={disabled} onClick={() => onAnswer(true)}>
        Allow
      </Button>
      <Button variant="raised" size="sm" disabled={disabled} onClick={() => onAnswer(false)}>
        Deny
      </Button>
    </div>
  );
}
