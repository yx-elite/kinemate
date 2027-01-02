"use client";

import { ALLOW_OR_DENY, allowOrDeny, type MotionFile, type ProposalListed } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Box, Brain, Check, Clapperboard, CornerUpLeft, Eye, Globe, HandHelping, Hand, type LucideIcon, Pencil, PencilRuler, RotateCcw, Search, ScanSearch, SlidersHorizontal, Undo2, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type KeyboardEvent, type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { CopyButton } from "@/components/copy-button";
import { Tool as Tip } from "@/components/model/stage-tools";
import { timeText } from "@/components/settings/plan-limits";
import { Button } from "@/components/ui/button";
import { drawn } from "@/lib/drawn";
import { secondsText } from "@/lib/run-text";
import { Answers, CardScroll, QuestionSet, sayWhyNotSent, setOf } from "./answers";
import { asksText, askText, isOfTour, linesOf, whyText } from "./change-words";
import { askedText, type ChatItem, changesMade } from "./chat-items";
import { editKey, type Edits } from "./prompt-bar";
import { ProposalView, type Shown } from "./proposal-view";
import { RefBadge, WithRefs } from "./ref-mark";
import { type Chosen, chosenKey, isRef, isShot } from "./refs";
import { RewindButton, type RewindTo, sayNotRewound } from "./rewind";
import { SuggestedViewsCard } from "./suggested-views";
import { SuggestedTourCard, useShotNames } from "@/components/tour/suggested-tour";
import type { RichText } from "./rich-text";

type RichTextComponent = typeof RichText;

let loadedRichText: RichTextComponent | null = null;
let richTextPromise: Promise<RichTextComponent> | null = null;

/** Starts loading Markdown and KaTeX in the background so replies render without shifting cards below them. */
export function preloadRichText(): Promise<RichTextComponent> {
  if (loadedRichText) return Promise.resolve(loadedRichText);
  richTextPromise ??= import("./rich-text")
    .then((found) => {
      loadedRichText = found.RichText;
      return found.RichText;
    })
    .catch((failed: unknown) => {
      richTextPromise = null;
      throw failed;
    });
  return richTextPromise;
}

/**
 * Kinora's reply: renders plain text at the same size and line height while Markdown and KaTeX
 * load, so buttons below it never shift under the pointer.
 */
function ReplyText({ text }: { text: string }) {
  const [Renderer, setRenderer] = useState<RichTextComponent | null>(() => loadedRichText);
  useEffect(() => {
    if (Renderer) return;
    let active = true;
    void preloadRichText()
      .then((found) => {
        if (active) setRenderer(() => found);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [Renderer]);
  if (Renderer) return <Renderer text={text} />;
  return (
    <div className="rich-text min-w-0 text-(length:--fs-name) leading-relaxed">
      <p className="my-1.5 whitespace-pre-wrap [overflow-wrap:anywhere] first:mt-0 last:mb-0">
        <WithRefs text={text} />
      </p>
    </div>
  );
}

type Tool = Extract<ChatItem, { kind: "tool" }>;

/** The two answers to a question that asks to allow one thing, as the tool box reads them. The buttons say them in your language. */
export const [ALLOW, DENY] = ALLOW_OR_DENY;

/** Kinora works: a small grid in the live colour, its cells lighting up in a wave. */
export function WorkingMark({ className }: { className?: string }) {
  return (
    <span role="img" aria-label={t("chat.status.working")} className={cn("inline-grid shrink-0 grid-cols-3 gap-[1.5px]", className)}>
      {Array.from({ length: 9 }, (_, cell) => (
        <i key={cell} className="size-[3px] bg-live opacity-[0.18] motion-safe:animate-cell" style={{ animationDelay: `${((cell % 3) + Math.floor(cell / 3)) * 120}ms` }} />
      ))}
    </span>
  );
}

/** Seconds since `from`, in milliseconds since 1970, or since this showed, ticking every tenth of a second. */
function useTicking(from?: number) {
  const [shown] = useState(Date.now);
  const started = from ?? shown;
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

/**
 * What you asked Kinora: one bubble on the right of the chat, and inside it everything starts at
 * the left, as you read it. The steps, the shots and the numbered things it is about come first, then your words.
 */
export function YouSaid({ id, message, find, chips }: { /** By which it is known again when it comes from the line of those that waited. */ id?: string; message: string; find: boolean; chips?: readonly Chosen[] }) {
  return (
    <div data-message={id} className="bubble ml-auto flex max-w-[86%] min-w-0 flex-col items-start gap-1.5 px-2.5 py-2 text-(length:--fs-name) leading-snug">
      {chips && chips.length > 0 && <ChosenChips chips={chips} inBubble />}
      <p data-words="" className="max-w-full whitespace-pre-wrap [overflow-wrap:anywhere]">
        <WithRefs text={askedText(message, find)} />
      </p>
    </div>
  );
}

/**
 * What a message is about, as chips: a step says what it does, a shot its number and title, a thing of
 * the machine its number and name. They wrap, and long words end in "…", so they never run out of their box. With `onRemove`,
 * each has a cross that takes it off, as above the box before you send.
 */
export function ChosenChips({ chips, onRemove, inBubble, className }: { chips: readonly Chosen[]; onRemove?: (key: string) => void; /** Inside your message's bubble, whose fill is a chip's own: there a chip is raised a little, so it still reads as a chip. */ inBubble?: boolean; className?: string }) {
  return (
    <ul aria-label={t("chat.box.chosen.name")} className={cn("flex max-w-full min-w-0 flex-wrap gap-1", className)}>
      {chips.map((chip) => {
        const key = chosenKey(chip);
        const Icon = !isRef(chip) && isShot(chip) ? Clapperboard : SlidersHorizontal;
        return (
          <li key={key} data-chip-ref={onRemove && isRef(chip) ? chip.n : undefined} className={cn("tag h-6 max-w-full min-w-0 shrink gap-1 pr-0.5 font-sans text-xs text-foreground", inBubble && "bg-card!")}>
            {isRef(chip) ? <RefBadge n={chip.n} className="-ml-0.5" /> : <Icon aria-hidden size={12} className="shrink-0 text-muted-foreground" />}
            <span className="truncate">{chip.words}</span>
            {onRemove ? (
              <Button variant="quiet" size="icon-sm" aria-label={t("chat.box.chosen.remove", { thing: chip.words })} className="size-5 shrink-0 [&_svg]:size-3!" onClick={() => onRemove(key)}>
                <X />
              </Button>
            ) : (
              <span className="w-1 shrink-0" />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** A message's quiet buttons: 18 px with 12 px icons, small beside the words so they never crowd them. */
const ACTION = "size-[18px] [&_svg]:size-3!";

/**
 * The small row under a message: when it was sent, then its buttons. It shows while you point at the
 * message or move into it with the keyboard, and while a menu of it is open, and fades.
 */
function MessageActions({ end, at, children }: { end?: boolean; at?: number; children: ReactNode }) {
  return (
    <div className={cn("flex h-6 items-center gap-px opacity-0 transition-opacity duration-150 group-hover/message:opacity-100 group-focus-within/message:opacity-100 has-aria-expanded:opacity-100 motion-reduce:transition-none", end ? "flex-row-reverse" : "-ml-1")}>
      {children}
      {at !== undefined && <time dateTime={new Date(at).toISOString()} className="px-1 text-[11px] text-muted-foreground tabular-nums">{timeText(new Date(at))}</time>}
    </div>
  );
}

/**
 * What you sent, with Copy, Edit and Rewind to here. Editing turns the bubble into a box with your words: Enter or
 * Send rewinds the chat to this message and sends it again, so the messages after it are gone, and
 * Kinora stops first if it still works. Escape or Cancel puts the bubble back. `edits` keeps the new words
 * under `id`: the box opens again with them when the chat is drawn anew, or when they couldn't be sent. One Kinora read in
 * the middle of a turn can only be copied.
 */
function YourMessage({ item, at, onEdit, rewind, edits, id }: { item: Extract<ChatItem, { kind: "you" }>; at?: number; rewind?: RewindTo; onEdit?: (item: Extract<ChatItem, { kind: "you" }>, message: string) => void; edits?: Edits; id: string }) {
  const [editing, setEditing] = useState(() => edits?.get(id));
  /** Whether you opened the box here. One that opens again by itself leaves the keys to where you type now. */
  const [opened, setOpened] = useState(false);
  const write = (words: string) => {
    edits?.set(id, words);
    setEditing(words);
  };
  const leave = () => {
    edits?.delete(id);
    setEditing(undefined);
  };
  const edit = () => {
    setOpened(true);
    write(item.message);
  };
  const shown = askedText(item.message, item.find);
  if (editing !== undefined && onEdit) {
    const send = () => {
      const words = editing.trim();
      if (!words && !item.find) return;
      leave();
      onEdit(item, words);
    };
    const keys = (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        leave();
      }
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        send();
      }
    };
    return (
      <div ref={(box) => box?.scrollIntoView({ block: "nearest" })} className="ml-auto flex w-[86%] scroll-mb-10 flex-col gap-1.5 py-1">
        <textarea
          aria-label={t("chat.yours.editName")}
          autoFocus={opened}
          rows={3}
          value={editing}
          onChange={(event) => write(event.target.value)}
          onKeyDown={keys}
          onFocus={(event) => event.currentTarget.setSelectionRange(event.currentTarget.value.length, event.currentTarget.value.length)}
          className="field min-h-16 resize-none px-2.5 py-1.5 text-(length:--fs-name) leading-snug"
        />
        <p className="text-xs text-muted-foreground">{t("chat.yours.editAbout")}</p>
        <div className="flex justify-end gap-1.5">
          <Button variant="raised" size="sm" onClick={leave}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" aria-label={t("chat.yours.sendEdited")} disabled={!editing.trim() && !item.find} onClick={send}>
            {t("chat.box.send")}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className={cn("group/message flex flex-col items-end py-1", item.inTurn && "pt-3")}>
      <YouSaid id={item.id} message={item.message} find={item.find} chips={[...(item.steps ?? []), ...(item.shots ?? []), ...(item.refs ?? [])]} />
      <MessageActions end at={at}>
        {rewind && item.rewinds !== undefined && <RewindButton turn={item.turn} at={at === undefined ? "" : timeText(new Date(at))} rewind={item.rewinds ? rewind : undefined} className={ACTION} />}
        {onEdit && (
          <Tip label={t("chat.yours.edit")} render={<Button variant="quiet" size="icon-sm" className={ACTION} onClick={edit} />}>
            <Pencil />
          </Tip>
        )}
        <CopyButton text={shown} tip className={ACTION} />
      </MessageActions>
    </div>
  );
}

/** Kinora thinks between two steps: a light sweeps across the word, and the seconds count up. */
export function Thinking({ words, from }: { words: string; /** When it began, in ms. Left out, it counts from when it showed. */ from?: number }) {
  const seconds = Math.max(0, useTicking(from));
  return (
    <div className="flex h-7 items-center gap-2 px-1.5 text-(length:--fs-name) text-muted-foreground">
      {/* A pixel up: the middle of the letters is higher than the middle of their line. */}
      <Brain size={14} className="relative -top-px shrink-0 motion-safe:animate-pulse" />
      <span className="shimmer-text">{words}</span>
      <span className="tabular-nums">{secondsText(seconds)}</span>
    </div>
  );
}

/** The icon of each tool. The ones left out look at something, such as a part. */
const TOOL_ICONS: Record<string, LucideIcon> = {
  overview: Box,
  search_parts: Search,
  parts_in_region: ScanSearch,
  ask_engineer: Hand,
  ask_to_change_approved: Hand,
  submit_proposal: HandHelping,
  tour_guide: Clapperboard,
  suggest_tour: Clapperboard,
  camera_line: Clapperboard,
  change_shots: Clapperboard,
  hide_in_tour: Clapperboard,
  add_shot: Clapperboard,
  remove_shot: Clapperboard,
  working_on: PencilRuler,
  web_search: Globe,
  web_fetch: Globe,
};

/** The tool of a row from a chat that kept only its words, which were English then. */
function toolFromWords(words: string): string | undefined {
  if (/camera line$| tour\b| shots?$/.test(words)) return "camera_line";
  if (/^Searching the web|^Reading (?!the cycle)/.test(words)) return "web_search";
  if (words.startsWith("Searching")) return "search_parts";
  if (words.startsWith("Looking at the parts in one place")) return "parts_in_region";
  if (words.startsWith("Looking at the whole")) return "overview";
  if (words.startsWith("Asking")) return "ask_engineer";
  if (words.startsWith("Handing in")) return "submit_proposal";
}

/** The icon for a tool use. */
function ToolIcon({ use }: { use: Tool }) {
  const Icon = TOOL_ICONS[use.tool ?? toolFromWords(use.words) ?? ""] ?? Eye;
  return <Icon size={14} className="relative shrink-0 text-muted-foreground" />;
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
  /** The new words of the messages you edit now, from `useMessage`, and the id of this chat. */
  edits?: Edits;
  chat?: string;
  /** Rewinds to a message, and takes the newest rewind back. Undefined where you can't: you don't build, or it is a past chat. */
  rewind?: RewindTo;
  onUndoRewind?: (rewound: Extract<ChatItem, { kind: "rewound" }>) => Promise<unknown>;
  /** When the chat started, in ms, so each message shows its time. */
  startedAt?: number;
  /** What moves on the timeline now, which names the steps of Kinora's changes. */
  motion?: MotionFile | null;
  /** Accepts or rejects a change Kinora waits to make. Undefined where you can't: you don't build, or the run ended. */
  onDecide?: (id: string, accept: boolean) => Promise<unknown>;
  /** Takes back one change of Kinora's, or all of them in this chat. Undefined where you can't. */
  onUndo?: (id?: string) => Promise<unknown>;
};

/** Brings a rewind's line into sight as it comes: you clicked further up, and its Undo stands here. */
const intoSight = (line: HTMLElement | null) => line?.scrollIntoView({ block: "nearest" });

/**
 * The chat's rows: Kinora's words, each tool use in plain words with how long it took, Kinora's
 * questions and requests with buttons while you can answer, and what it handed in. A tool use that
 * looks at parts or at a space is a button: it shows them in 3D.
 */
export function ChatSteps({ items, live, onAnswer, onPermit, focus, onTool, proposals, shown, onShow, waiting, onEdit, edits, chat = "", rewind, onUndoRewind, startedAt, motion, onDecide, onUndo }: Props) {
  const sentAt = (item: ChatItem) => (startedAt === undefined ? undefined : startedAt + (item.at ?? 0) * 1000);
  const made = changesMade(items);
  return (
    <ol aria-label={t("chat.rows")} className="flex flex-col gap-0.5">
      {items.map((item) => {
        switch (item.kind) {
          case "you":
            return (
              <li key={item.key}>
                <YourMessage item={item} at={sentAt(item)} onEdit={item.inTurn ? undefined : onEdit} rewind={item.inTurn ? undefined : rewind} edits={edits} id={editKey(chat, item)} />
              </li>
            );
          case "rewound": {
            const time = item.to === undefined || startedAt === undefined ? "" : timeText(new Date(startedAt + item.to * 1000));
            // Once you sent the next message, it is a small note of what happened.
            const wentOn = items.slice(items.indexOf(item)).some(({ kind }) => kind === "you");
            return (
              <li
                key={item.key}
                ref={item === items.at(-1) ? intoSight : undefined}
                className={cn("flex items-center gap-2 px-1.5", wentOn ? "min-h-7 text-(length:--fs-row) text-muted-foreground" : "mt-1 min-h-9 scroll-mb-4 text-(length:--fs-name)")}
              >
                <RotateCcw size={14} className="shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{t("chat.rewind.done", { time })}</span>
                {onUndoRewind && item.newest && (
                  <UndoButton quiet={wentOn} label={t("chat.rewind.undoName", { time })} className={cn(wentOn && "text-(length:--fs-row)")} onUndo={() => onUndoRewind(item).catch(sayNotRewound)}>
                    {t("chat.rewind.undo")}
                  </UndoButton>
                )}
              </li>
            );
          }
          case "text":
            return (
              <li key={item.key} className="group/message px-1.5 pt-1.5">
                <ReplyText text={item.text} />
                <MessageActions at={sentAt(item)}>
                  <CopyButton text={item.text} tip className={ACTION} />
                </MessageActions>
              </li>
            );
          case "tool":
            return <ToolRow key={item.key} tool={item} since={item.at === undefined ? undefined : sentAt(item)} focused={focus === item.key} onTool={onTool} />;
          case "question": {
            // Questions asked together are one card, where the first of them stands: you answer them in a row.
            const together = live ? setOf(item, items) : [];
            if (together.length > 0 && item.answer === undefined && !item.over)
              return together[0].id !== item.id ? null : (
                <li key={item.key} className="py-1">
                  <section aria-label={t("chat.ask.asks")} className="pane-inset p-3 text-(length:--fs-name)">
                    <QuestionSet questions={together} onAnswer={onAnswer} />
                  </section>
                </li>
              );
            return (
              <li key={item.key} className="py-1">
                <QuestionCard question={item} live={live} onAnswer={onAnswer} />
              </li>
            );
          }
          case "permission":
            return (
              <li key={item.key} className="py-1">
                <PermissionCard permission={item} live={live} onPermit={onPermit} />
              </li>
            );
          case "change":
            return (
              <li key={item.key} className="py-1">
                <ChangeRow change={item} motion={motion ?? null} live={live} onDecide={onDecide} onUndo={onUndo} />
              </li>
            );
          case "proposal": {
            const found = proposals?.find((proposal) => proposal.id === item.proposal);
            return (
              <li key={item.key} className="py-1">
                <div className="pane overflow-hidden">
                  <p className="flex h-9 items-center gap-2 border-b px-3 text-(length:--fs-name) font-medium">
                    <HandHelping size={14} className="text-muted-foreground" />
                    {t("chat.found.name")}
                  </p>
                  {found ? <ProposalView proposal={found} shown={shown} onShow={onShow} /> : <p className="px-3 py-2 text-(length:--fs-name) text-muted-foreground">{t("chat.found.savedAs", { proposal: item.proposal })}</p>}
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
      {onUndo && made.length > 1 && !waiting && (
        <li key="undo-all" className="flex justify-end pt-1">
          <UndoButton label={t("chat.change.undoAllName")} onUndo={() => onUndo()}>
            {t("chat.change.undoAll", { changes: made.length })}
          </UndoButton>
        </li>
      )}
    </ol>
  );
}

/**
 * A tool use's row, the same whether it is a button (it shows parts in 3D) or plain words: 6 px to its icon and from its
 * check, as Kinora's words above and below it, so every icon, word, time and check stands in one line down the chat.
 */
const TOOL_ROW = "relative flex h-7 min-w-0 flex-1 items-center gap-2 overflow-hidden px-1.5 text-left text-(length:--fs-name)";

/**
 * One tool use. While it runs, a fill wipes slowly across the row and its seconds count up. Then it
 * shows how long it took, with a check, or a cross in red when it failed, with why under it. One that
 * Kinemate's check sent back is no fault of yours or the app's: Kinora reads why and corrects it, so the
 * row stays calm, and the check's words, written for Kinora, wait behind Why.
 */
function ToolRow({ tool, since, focused, onTool }: { tool: Tool; /** When it began, in ms since 1970, where the chat keeps its times. */ since?: number; focused: boolean; onTool: (tool: Tool) => void }) {
  const running = tool.state === "running";
  const failed = tool.state === "failed";
  const sentBack = tool.state === "sent-back";
  const [whyOpen, setWhyOpen] = useState(false);
  const words = (
    <>
      {running && <Wipe />}
      <ToolIcon use={tool} />
      <span className="relative truncate">{tool.words}</span>
      <span className={cn("relative ml-auto flex shrink-0 items-center gap-1.5 pl-2 text-xs tabular-nums", failed ? "text-bad" : "text-muted-foreground")}>
        {running ? <RunningFor from={since} /> : tool.seconds !== undefined && secondsText(tool.seconds)}
        {!running && (failed ? <X size={13} aria-label={t("chat.tool.failed")} /> : !sentBack && <Check size={13} aria-label={t("chat.tool.done")} />)}
        {sentBack && <CornerUpLeft size={13} aria-hidden />}
      </span>
    </>
  );
  const looks = tool.paths.length > 0 || tool.box !== undefined;
  return (
    <li data-chat-key={tool.key} className="flex flex-col">
      <div className="flex h-7 items-center">
      {looks ? (
        <button type="button" aria-pressed={focused} data-says={tool.words} className={cn(TOOL_ROW, "item select-none")} onClick={() => onTool(tool)}>
          {words}
        </button>
      ) : (
        <div data-says={tool.words} className={TOOL_ROW}>
          {words}
        </div>
      )}
      </div>
      {sentBack && (
        <div className="mb-1 ml-7 flex flex-col text-xs leading-5 text-muted-foreground">
          <p>
            {t("chat.tool.sentBack")}{" "}
            <Button variant="link" className="inline h-auto p-0 text-xs text-foreground" aria-expanded={whyOpen} onClick={() => setWhyOpen(!whyOpen)}>
              {t(whyOpen ? "chat.tool.hideWhy" : "chat.tool.why")}
            </Button>
          </p>
          {whyOpen && <p className="whitespace-pre-line wrap-anywhere">{tool.why}</p>}
        </div>
      )}
      {failed && tool.why && <p className="mb-1 ml-7 line-clamp-4 text-xs leading-5 whitespace-pre-line text-muted-foreground">{tool.why}</p>}
      {tool.state === "done" && tool.views && <SuggestedViewsCard suggested={tool.views} />}
      {tool.state === "done" && tool.tour && <SuggestedTourCard suggested={tool.tour} />}
    </li>
  );
}

function RunningFor({ from }: { from?: number }) {
  return <>{secondsText(Math.max(0, useTicking(from)))}</>;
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
 * Takes back Kinora's changes, or a rewind. A `quiet` one has no fill until you point at it, its words end where the
 * row does, and it is taller for a finger. A change that can't be undone, because a step changed since, says why in a toast.
 */
function UndoButton({ label, quiet = false, className, onUndo, children }: { label: string; quiet?: boolean; className?: string; onUndo: () => Promise<unknown>; children: ReactNode }) {
  const [undoing, setUndoing] = useState(false);
  const undo = () => {
    setUndoing(true);
    onUndo()
      .catch((failed: unknown) => toast.error(failed instanceof Error ? failed.message : t("chat.change.notUndone")))
      .finally(() => setUndoing(false));
  };
  return (
    <Button variant={quiet ? "quiet" : "raised"} size="sm" aria-label={label} data-says={label} disabled={undoing} className={cn(quiet && "-mr-2.5 pointer-coarse:h-9", className)} onClick={undo}>
      <Undo2 className={quiet ? "size-3.5" : undefined} />
      {children}
    </Button>
  );
}

type Change = Extract<ChatItem, { kind: "change" }>;

/** How a change of Kinora's ended, in words, once it is no longer waiting. */
function changeEnd(change: Change): string | undefined {
  if (change.undone) return t("chat.change.undone");
  if (change.result === "rejected") return t("chat.change.rejected");
  if (change.result === "no-answer") return t("chat.change.noAnswer");
  if (change.result === "failed") return t("chat.change.notMade", { why: change.failed ?? t("chat.change.noFit") });
  return undefined;
}

/**
 * A change Kinora makes to the motion or to the tour: each step or shot it touches in one line, and why.
 * While it waits for you (Ask before is on in Settings › AI), Accept and Reject; the timeline shows the
 * change as a see-through preview meanwhile. Once it is in, Undo takes it back.
 */
function ChangeRow({ change, motion, live, onDecide, onUndo }: { change: Change; motion: MotionFile | null; live: boolean; onDecide?: Props["onDecide"]; onUndo?: Props["onUndo"] }) {
  const [sending, setSending] = useState(false);
  const names = useShotNames(motion, change.tour);
  const waits = change.ask && change.result === undefined;
  const decide = (accept: boolean) => {
    if (!onDecide) return;
    setSending(true);
    onDecide(change.id, accept).catch(sayWhyNotSent).finally(() => setSending(false));
  };
  if (waits)
    return (
      <section aria-label={asksText(change)} data-change={change.id} className="pane-inset flex flex-col gap-2 p-3 text-(length:--fs-name)">
        <p className="font-medium leading-snug">{askText(change, names).headline}</p>
        <ChangeAsk change={change} motion={motion} disabled={sending} onDecide={live && onDecide ? decide : undefined} />
      </section>
    );
  const ended = changeEnd(change);
  const Icon = isOfTour(change) ? Clapperboard : SlidersHorizontal;
  // The icon and the button stand on the middle of the first line, 18 px high. The button reaches past that line, so it
  // never makes the row taller, and the reason stands right under the lines.
  return (
    <section aria-label={t("chat.change.name")} data-change={change.id} className="flex items-start gap-2 px-1.5 py-0.5 text-(length:--fs-name) leading-4.5 pointer-coarse:py-1.5">
      <Icon aria-hidden size={14} className="mt-0.5 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <ul className={cn("flex flex-col gap-0.5", ended && "text-muted-foreground")}>
          {linesOf(change, names).map((line, at) => (
            <li key={at}>{line}</li>
          ))}
        </ul>
        {change.why && <p className="text-(length:--fs-row) text-muted-foreground">{whyText(change)}</p>}
        {ended && <p className="text-(length:--fs-row) text-muted-foreground">{ended}</p>}
      </div>
      {change.result === "applied" && !change.undone && onUndo && (
        <UndoButton quiet label={t("chat.change.undoOne")} className="-my-1.25 pointer-coarse:-my-2.25" onUndo={() => onUndo(change.id)}>
          {t("common.undo")}
        </UndoButton>
      )}
    </section>
  );
}

/**
 * A change of Kinora's that waits for you, in the chat and on the card that rises from the dock, under its
 * headline: each step or shot it touches in one line, why, then Accept and Reject. Without `onDecide` it waits for the
 * builder. `onCard` sets the lines and buttons a little closer to the card's title and foot, and lets the lines scroll.
 */
export function ChangeAsk({ change, motion, disabled, onDecide, onCard }: { change: Change; motion: MotionFile | null; disabled: boolean; onDecide?: (accept: boolean) => void; onCard?: boolean }) {
  const { facts, lines, rows } = askText(change, useShotNames(motion, change.tour));
  const told = (
    <>
      {facts && <p className="text-muted-foreground tabular-nums">{facts}</p>}
      {rows.length > 0 && (
        <ul className="flex flex-col">
          {rows.map(({ id, name, title, says, detail }) => (
            <li key={id} className="flex gap-2.5 py-1 leading-5 tabular-nums">
              <span className="min-w-13 shrink-0 text-muted-foreground">{name}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{title}</span>
                {says && <span className="text-muted-foreground">{says}</span>}
              </span>
              {!says && detail}
            </li>
          ))}
        </ul>
      )}
      {lines.length > 0 && (
        <ul className="flex flex-col gap-0.5 leading-snug">
          {lines.map((line, at) => (
            <li key={at}>{line}</li>
          ))}
        </ul>
      )}
      {change.why && <p className="text-xs leading-5 text-muted-foreground">{whyText(change)}</p>}
    </>
  );
  return (
    <>
      {onCard ? <CardScroll>{told}</CardScroll> : told}
      {onDecide ? <AllowOrDeny yes={t("chat.change.accept")} no={t("chat.change.reject")} disabled={disabled} onAnswer={onDecide} className={cn(onCard && "pt-1")} /> : <p className="text-muted-foreground">{t("chat.ask.waiting")}</p>}
    </>
  );
}

/**
 * A question from Kinora: its options as buttons, a box for your own answer, and "use your best
 * guess". A question that asks you to allow one thing, such as a change to a step you approved,
 * shows only Allow and Deny, as a request to use a tool does.
 */
function QuestionCard({ question, live, onAnswer }: { question: Extract<ChatItem, { kind: "question" }>; live: boolean; onAnswer: Props["onAnswer"] }) {
  const [sending, setSending] = useState(false);
  const waiting = question.answer === undefined && !question.over;
  const send = (answer: string | null) => {
    setSending(true);
    onAnswer(question.id, answer).catch(sayWhyNotSent).finally(() => setSending(false));
  };
  if (allowOrDeny(question.options))
    return (
      <section aria-label={t("chat.ask.asksFirst")} className="pane-inset flex flex-col gap-2.5 p-3 text-(length:--fs-name)">
        <p className="leading-snug font-medium">{question.question}</p>
        {waiting && live && <AllowOrDeny disabled={sending} onAnswer={(allow) => send(allow ? ALLOW : DENY)} />}
        {question.over && <p className="text-muted-foreground">{t("chat.ask.runEnded")}</p>}
        {waiting && !live && <p className="text-muted-foreground">{t("chat.ask.waiting")}</p>}
        {question.answer !== undefined && <p className="text-muted-foreground">{question.answer === null ? t("chat.change.noAnswer") : question.answer === ALLOW ? t("chat.ask.allowed") : question.answer === DENY ? t("chat.ask.denied") : t("chat.ask.you", { answer: question.answer })}</p>}
      </section>
    );
  return (
    <section data-guide={waiting && live ? "question" : undefined} aria-label={t("chat.ask.asks")} className="pane-inset flex flex-col gap-2.5 p-3 text-(length:--fs-name)">
      <p className="font-medium leading-snug">{question.question}</p>
      {waiting && live && (
        <>
          <Answers question={question} disabled={sending} onSend={send} />
          <Button variant="link" size="sm" disabled={sending} className="-ml-0.5 self-start px-0.5" onClick={() => send(null)}>
            {t("chat.ask.skipGuess")}
          </Button>
        </>
      )}
      {question.over && <p className="text-muted-foreground">{t("chat.ask.runEnded")}</p>}
      {waiting && !live && <p className="text-muted-foreground">{t("chat.ask.waitingAnswer")}</p>}
      {question.answer !== undefined && <p className="text-muted-foreground">{question.answer === null ? t("chat.ask.noAnswer") : t("chat.ask.you", { answer: question.answer })}</p>}
    </section>
  );
}

/** A box for your own answer to a question, in the chat and on the card that rises from the dock. */
/** Kinora asks before a tool use: one its tool box doesn't cover, or any while you chose Ask first. Allow is the main button. */
function PermissionCard({ permission, live, onPermit }: { permission: Extract<ChatItem, { kind: "permission" }>; live: boolean; onPermit: Props["onPermit"] }) {
  const [sending, setSending] = useState(false);
  const waiting = permission.allow === undefined && !permission.over;
  const answer = (allow: boolean) => {
    setSending(true);
    onPermit(permission.id, allow).catch(sayWhyNotSent).finally(() => setSending(false));
  };
  return (
    <section aria-label={t("chat.ask.asksFirst")} className="pane-inset flex flex-col gap-2.5 p-3 text-(length:--fs-name)">
      <p className="leading-snug">{drawn("chat.ask.asksFirstWhat", { what: <span className="font-medium">{permission.words}</span> })}</p>
      {waiting && live && <AllowOrDeny disabled={sending} onAnswer={answer} />}
      {waiting && !live && <p className="text-muted-foreground">{t("chat.ask.waiting")}</p>}
      {permission.over && <p className="text-muted-foreground">{t("chat.ask.runEnded")}</p>}
      {permission.allow !== undefined && <p className="text-muted-foreground">{t(permission.allow ? "chat.ask.allowed" : "chat.ask.denied")}</p>}
    </section>
  );
}

/**
 * Yes, the main button, and no: Allow and Deny, the answers to a request to use a tool or to change an
 * approved step, unless `yes` and `no` name them otherwise, such as Accept and Reject for a change.
 */
export function AllowOrDeny({ disabled, onAnswer, className, yes = t("chat.ask.allow"), no = t("chat.ask.deny") }: { disabled: boolean; onAnswer: (allow: boolean) => void; className?: string; yes?: string; no?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      <Button size="sm" disabled={disabled} onClick={() => onAnswer(true)}>
        {yes}
      </Button>
      <Button variant="raised" size="sm" disabled={disabled} onClick={() => onAnswer(false)}>
        {no}
      </Button>
    </div>
  );
}
