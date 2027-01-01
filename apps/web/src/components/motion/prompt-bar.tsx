"use client";

import { type KinoraCommand, kinoraCommands, type LiveText, type Skill, skillCommand } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { ArrowUp, Check, ChevronUp, MessagesSquare, Mic, Sparkle, Square, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { type Dispatch, type FocusEvent, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject, type SetStateAction, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ErrorNote } from "@/components/error-note";
import { Tool } from "@/components/model/stage-tools";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { itemClass } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Blocked } from "@/components/provider/ai-line";
import { useVoice } from "@/components/voice/use-voice";
import { drawn } from "@/lib/drawn";
import { EASE_FLUID, EASING_FLUID } from "@/lib/glide";
import { Keys } from "@/components/keys";
import { type AgentChoice, AskMenu, ChoiceMenu } from "./agent-choice";
import { sayWhyNotSent } from "./answers";
import { RefBadge } from "./ref-mark";
import { type Chosen, isRef, isShot, type Thing } from "./refs";
import { skillsFor } from "./skill-words";

/** How long the bar takes to flow between the dock and the chat card. */
const FLOW_S = 0.8;
/** The flow's middle stop: how far it is at that moment, and when that moment comes. */
const MID = 0.55;
const MID_AT = 0.45;
/** How many times the flowing copy's corner is set on its way. */
const CORNER_STEPS = 12;
/** How the dock opens wide and closes again, and how the ask card rises from it. */
export const OPEN = { duration: 0.42, ease: EASE_FLUID };

/** The dock's width while it waits, and while you use it. */
const DOCK_SMALL = 340;
const DOCK_WIDE = 560;
/** The dock's corner: a menu's while small, a card's once wide. */
const CORNER_SMALL = 12;
export const CORNER_WIDE = 20;
/** How far the words move down as the dock opens wide, so they get room under its top edge. */
const WIDE_DROP = 6;
/** What shows once the dock opened wide: it fades in as the frame finishes growing. */
const AFTER_WIDE = { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2, delay: 0.16 } };
/** One line of words in the bar. */
const LINE = 20;
/** How tall the dock is while it waits. */
const SMALL_HIGH = 36;

/**
 * The bar on screen now, and where it was just before it moved, so the next one flows from there.
 * One object, changed in place: the React Compiler drops a hook's writes to a module `let`.
 */
const moving: { showing: Set<HTMLElement>; from: { frame: DOMRect; corner: number } | null } = { showing: new Set(), from: null };

/** Notes where the bar is, just before it moves between the dock and the chat card. */
export function barMoves() {
  const [bar] = moving.showing;
  moving.from = bar ? { frame: bar.getBoundingClientRect(), corner: cornerOf(bar) } : null;
  // A note no bar took, such as when the chat has no bar for you, is forgotten.
  requestAnimationFrame(() => requestAnimationFrame(() => (moving.from = null)));
}

/**
 * When the bar moved, a plain copy of its frame flows from where it was to where it is now, in a
 * soft arc above every card, and the bar itself fades in as it lands.
 */
function useFlowIn(ref: RefObject<HTMLElement | null>) {
  const still = useReducedMotion();
  useLayoutEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    moving.showing.add(bar);
    const from = moving.from;
    moving.from = null;
    if (from && !still) flow(bar, from);
    return () => {
      moving.showing.delete(bar);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

const cornerOf = (bar: HTMLElement) => parseFloat(getComputedStyle(bar).borderTopLeftRadius) || 0;

function flow(bar: HTMLElement, { frame: from, corner: fromCorner }: { frame: DOMRect; corner: number }) {
  const to = bar.getBoundingClientRect();
  const ghost = bar.cloneNode(false) as HTMLElement;
  ghost.removeAttribute("aria-label");
  ghost.setAttribute("aria-hidden", "true");
  // The copy flies outside every card. Over a dark stage on a light page it keeps the cards' dark colours (`on-stage`), not the page's white.
  ghost.classList.add("on-stage");
  // The copy has its end size from the start and only moves and scales, so the browser's compositor
  // plays it alone: a changing width or height would lay the page out again each frame, and stutter beside a 3D view.
  Object.assign(ghost.style, { position: "fixed", left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`, boxSizing: "border-box", margin: "0", zIndex: "60", pointerEvents: "none", transformOrigin: "0 0", willChange: "transform, opacity" });
  document.body.append(ghost);
  const dx = from.left - to.left;
  const dy = from.top - to.top;
  const wide = from.width / to.width;
  const tall = from.height / to.height;
  // It lifts a little on its way, like something poured, not slid.
  const lift = Math.min(96, Math.abs(dx) * 0.2);
  const at = (part: number, lifted: number) => ({
    transform: `translate(${dx * (1 - part)}px, ${dy * (1 - part) - lifted}px) scale(${wide + (1 - wide) * part}, ${tall + (1 - tall) * part})`,
  });
  const ms = FLOW_S * 1000;
  const timing = { duration: ms, easing: EASING_FLUID, fill: "forwards" } as const;
  ghost.animate([at(0, 0), { ...at(MID, lift), offset: MID_AT }, at(1, 0)], timing);
  // A scaled box has squashed corners. Its corner is scaled back at each moment, so it stays round all the way,
  // from the corner it left with to the one it lands with.
  const toCorner = cornerOf(bar);
  const corners = Array.from({ length: CORNER_STEPS + 1 }, (_, step) => {
    const offset = step / CORNER_STEPS;
    const part = offset < MID_AT ? (offset / MID_AT) * MID : MID + ((offset - MID_AT) / (1 - MID_AT)) * (1 - MID);
    const corner = fromCorner + (toCorner - fromCorner) * part;
    return { offset, borderRadius: `${corner / (wide + (1 - wide) * part)}px / ${corner / (tall + (1 - tall) * part)}px` };
  });
  ghost.animate(corners, timing);
  ghost.animate([{ opacity: 1 }, { opacity: 1, offset: 0.86 }, { opacity: 0 }], { duration: ms + 120, fill: "forwards" }).finished.then(() => ghost.remove());
  bar.animate([{ opacity: 0 }, { opacity: 0, offset: 0.72 }, { opacity: 1 }], { duration: ms + 100 });
}

/** Holds the chat draft above both PromptBar mount sites (card + dock) so typing doesn't re-render MotionPanel or ChatSteps. */
export type DraftStore = {
  get: () => string;
  set: (next: string) => void;
  /** Puts `words` on a line after what you typed, unless they stand there already. */
  add: (words: string) => void;
  subscribe: (hear: () => void) => () => void;
};

export function createDraftStore(initial = ""): DraftStore {
  let value = initial;
  const listeners = new Set<() => void>();
  const set = (next: string) => {
    if (next === value) return;
    value = next;
    for (const hear of listeners) hear();
  };
  return {
    get: () => value,
    set,
    add(words: string) {
      const typed = value.trimEnd();
      if (!typed.endsWith(words)) set(typed ? `${typed}\n${words}` : words);
    },
    subscribe(hear: () => void) {
      listeners.add(hear);
      return () => void listeners.delete(hear);
    },
  };
}

export type Message = {
  draft: DraftStore;
  /** The steps, the shots and the numbered things it is about, chosen on the timeline, the part menu or the @ list. */
  chips: Chosen[];
  setChips: Dispatch<SetStateAction<Chosen[]>>;
  /** The new words of the older messages whose edit is open, by `editKey`. */
  edits: Edits;
};

export type Edits = Map<string, string>;
/** An older message of chat `chat`, which no other one shares: after a rewind the next message takes its place, but not its time. */
export const editKey = (chat: string, { key, at }: { key: string; at?: number }) => `${chat}:${at ?? key}`;

/**
 * The message you are writing, and the edits of older ones. The stage holds them, not the chat: on a phone the chat is in a
 * drawer, and a phone turned to wide draws the chat anew in its panel, with your words still in it. `tour` and `cycle` are the ones that are open.
 */
export function useMessage(tour: string, cycle: string): Message {
  const [draft] = useState(() => createDraftStore());
  const [chips, setChips] = useState<Chosen[]>([]);
  const [edits] = useState<Edits>(() => new Map());
  // A shot you pointed at is of the tour that was open then, and a step of the cycle. Your message goes with those that
  // are open now, and a copied cycle has the same step ids, so a step left here would be another one there.
  const [pointedIn, setPointedIn] = useState({ tour, cycle });
  if (pointedIn.tour !== tour || pointedIn.cycle !== cycle) {
    setPointedIn({ tour, cycle });
    setChips(chips.filter((chip) => isRef(chip) || (!isShot(chip) && pointedIn.cycle === cycle)));
  }
  return { draft, chips, setChips, edits };
}

function useDraft(draft: DraftStore): string {
  return useSyncExternalStore(draft.subscribe, draft.get, draft.get);
}

type Props = {
  draft: DraftStore;
  /** A run goes on: the arrow turns into Stop. */
  busy: boolean;
  /** On the stage's dock, or at the foot of the chat card. */
  where: "dock" | "card";
  /** Whether your words start a chat or go on in one, for the hint in the empty box. */
  asks: "first" | "followUp";
  error?: string;
  onSend: () => void;
  onStop: () => Promise<unknown>;
  /** What holds the box while the AI can't run: its line stands over it and nothing is sent. Your words stay. */
  blocked?: Blocked;
  /** Words that are sent already and wait until the page knows the chat: Send is off until they go or you change them. */
  early?: string;
  /** The model and effort of the next run. None before an AI is connected. */
  choice?: AgentChoice;
  onChoice: (change: Partial<AgentChoice>) => void;
  /** The skills / lists. */
  skills: readonly Skill[];
  /** A note tucked behind the bar's top edge, such as the offer to keep a hint as a skill. */
  note?: ReactNode;
  /** Tells whether you use the dock now: it opens wide while it has focus or hears you. */
  onWide?: (wide: boolean) => void;
  /** Opens the chat card from the dock without sending, such as for past chats. */
  onOpen?: () => void;
  /** The workspace's and module's names, so the speech model spells them right. */
  names?: readonly string[];
  /** The steps and things the message is about, as chips above your words. */
  chips?: ReactNode;
  /** The parts and groups whose name has what you typed after an @, the likeliest first. */
  mentions: (typed: string) => Mention[];
  /** Adds the thing you picked from the @ list to the message, and says which number it has. */
  onMention: (thing: Thing) => number;
  /** The numbers the chat's things have: "@2" in your words is one of them, not the start of a name. */
  numbers?: readonly number[];
};

/** A row of the @ list: a thing of the machine, what kind it is, and its number when the chat has it already. */
export type Mention = { thing: Thing; kind: string; n?: number };

/**
 * The box's words while you speak: what you wrote, then what you said so far, split where the
 * grey part starts. `shown` is all of it, the same words `onHeard` writes in once you are done.
 */
function liveWords(text: string, { committed, tentative }: LiveText) {
  const before = text.trim() && (committed || tentative) ? `${text.trimEnd()} ` : text.trim() ? text.trimEnd() : "";
  const sure = committed && tentative ? `${committed} ` : committed;
  return { before, committed: sure, tentative, shown: before + sure + tentative };
}

const NO_NUMBERS: readonly number[] = [];

/** A row of the list above the bar, whichever list shows: its key, what it shows, and what picking it does. */
type Row = { key: string; title: ReactNode; about: string; pick: () => void; /** One line, with `about` at its end: for short words, such as a part's kind. */ slim?: boolean };

/** The / list for what follows the /: the built-in rows that fit, then your skills, which each find what moves with their hint. */
function commandsFor(typed: string, skills: readonly Skill[]): KinoraCommand[] {
  return [...kinoraCommands().filter((command) => command.name.startsWith(typed.toLowerCase())), ...skillsFor(typed, skills).map(skillCommand)];
}

/**
 * Where you ask Kinora: a box that grows with what you write, the model and effort, a microphone,
 * and the send arrow, which turns into Stop while Kinora works. Enter sends, Shift+Enter starts a
 * new line. Type / and the commands show above the bar: `/find`, `/real`, `/check`, `/fill`, `/views` and `/tour`, then
 * your skills. Pick one and it is written in. Type @ and the machine's groups and parts show: pick
 * one and it joins the message as a chip, with its number written where you typed.
 *
 * On the dock it waits small at the bottom of the stage. Click it or press / and it opens wide,
 * with room for three lines: its frame grows while the words stay put, so nothing jumps. Escape,
 * or a click elsewhere, makes it small again. In the chat card it sits at the foot, with room for
 * two lines.
 */
export function PromptBar({ draft, busy, where, asks, error, onSend, onStop, blocked, early, choice, onChoice, skills, note, onWide, onOpen, names = [], chips, mentions, onMention, numbers = NO_NUMBERS }: Props) {
  const text = useDraft(draft);
  const onText = draft.set;
  const ref = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [stopping, setStopping] = useState(false);
  const [focused, setFocused] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const still = useReducedMotion();
  const micButton = useRef<HTMLButtonElement>(null);
  // What you said goes at the end of what you wrote.
  const voice = useVoice({
    names,
    onHeard: (heard) => {
      onText(text.trim() ? `${text.trimEnd()} ${heard}` : heard);
      box.current?.focus();
    },
  });
  const shownError = voice.tryAgain ? (
    <>
      {voice.error}{" "}
      <Button type="button" variant="link" className="inline h-auto p-0 text-foreground underline underline-offset-4" onClick={voice.tryAgain}>
        {t("common.tryAgain")}
      </Button>
    </>
  ) : (
    (voice.error ?? error)
  );
  // While you speak, the words so far show after what you wrote, the part that may still change in grey.
  const live = voice.live && liveWords(text, voice.live);
  const dock = where === "dock";
  const recording = voice.recording !== null;
  const wide = dock && (focused || choosing || recording || voice.writing);
  // Small on the dock, the bar shows the / key that opens it. Open, it says what / does instead.
  const hint = t(busy ? "chat.box.working" : dock && !wide ? `chat.box.hint.${asks}` : `chat.box.hintOpen.${asks}`);
  useEffect(() => {
    onWide?.(wide);
    return () => onWide?.(false);
  }, [wide]); // eslint-disable-line react-hooks/exhaustive-deps

  // Type / and the skills show, those whose name has what follows it. Escape hides them until you type on.
  const typed = /^\/([a-z0-9-]*)$/.exec(text)?.[1];
  // Type @ and the machine's groups and parts show, those whose name has what follows it, up to where you write.
  const [caret, setCaret] = useState(0);
  // A name may have spaces, so the words after the @ count too, for as long as some name has them. One of the chat's numbers, such as "@2", is a thing already picked.
  const written = /(?:^|\s)@([^@\n]{0,60})$/.exec(text.slice(0, caret))?.[1];
  const number = written === undefined ? undefined : /^(\d{1,2})(?!\d)/.exec(written)?.[1];
  const asked = number !== undefined && numbers.includes(Number(number)) ? undefined : written;
  const offered = asked === undefined ? [] : mentions(asked);
  const mention = asked !== undefined && (offered.length > 0 || !/\s/.test(asked)) ? asked : undefined;
  const [hiddenAt, setHiddenAt] = useState<string>();
  const listing = (typed !== undefined || mention !== undefined) && hiddenAt !== text && focused;
  const [active, setActive] = useState(0);
  // The caret goes there as soon as the words are in the box, before the next key: later, a quick key would land in the wrong place.
  const caretNext = useRef<number | null>(null);
  /** Writes `next` in the box, with the caret after its first `end` letters. */
  const write = (next: string, end?: number) => {
    const to = end ?? next.length;
    onText(next);
    setCaret(to);
    setActive(0);
    caretNext.current = to;
  };
  useLayoutEffect(() => {
    if (caretNext.current === null) return;
    box.current?.setSelectionRange(caretNext.current, caretNext.current);
    caretNext.current = null;
  }, [text]);
  const found: Row[] = !listing
    ? []
    : mention !== undefined
      ? offered.map(({ thing, kind, n }) => ({
          key: "path" in thing ? thing.path : thing.mover,
          title: (
            <span className="flex w-full min-w-0 items-center gap-1.5">
              {n !== undefined && <RefBadge n={n} />}
              <span className="truncate">{thing.words}</span>
            </span>
          ),
          about: kind,
          slim: true,
          // The number takes the place of the @ and what you typed after it.
          pick: () => {
            const start = caret - mention.length - 1;
            const written = `@${onMention(thing)} `;
            write(text.slice(0, start) + written + text.slice(caret), start + written.length);
          },
        }))
      : commandsFor(typed!, skills).map((command) => ({ key: command.text, title: `/${command.name}`, about: command.about, pick: () => write(command.text) }));
  const at = Math.min(active, Math.max(0, found.length - 1));
  const empty = !text.trim();

  // The box grows with all its words; past 132 px the frame around it scrolls. Small on the dock, it shows one line.
  useLayoutEffect(() => {
    const area = box.current;
    if (!area) return;
    area.style.height = "auto";
    const least = dock ? (wide ? 3 * LINE : LINE) : 2 * LINE;
    area.style.height = `${dock && !wide ? LINE : Math.max(area.scrollHeight, least)}px`;
  }, [text, wide, dock, live?.shown]);
  // After the box took its height, so the flow lands on the bar's real frame.
  useFlowIn(ref);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (busy) {
      setStopping(true);
      onStop().catch(sayWhyNotSent).finally(() => setStopping(false));
    } else if (!blocked) onSend();
  };
  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (live) return;
    if (listing && ["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(event.key)) {
      event.preventDefault();
      const count = Math.max(1, found.length);
      if (event.key === "ArrowDown") setActive((at + 1) % count);
      else if (event.key === "ArrowUp") setActive((at - 1 + count) % count);
      else if (event.key === "Escape") setHiddenAt(text);
      else if (found[at]) found[at].pick();
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!busy && !empty) submit();
    } else if (event.key === "Escape" && dock) {
      event.preventDefault();
      event.currentTarget.blur();
    }
  };
  // The bar, its note and the skills count as one place: moving between them keeps the dock open.
  const focusMoves = {
    onFocus: () => setFocused(true),
    onBlur: (event: FocusEvent<HTMLElement>) => !event.currentTarget.contains(event.relatedTarget) && setFocused(false),
  };
  const toBox = (event: { target: EventTarget; currentTarget: EventTarget }) => event.target === event.currentTarget && box.current?.focus();

  const words = (
    <ScrollArea className="max-h-[132px]">
      <div className="relative">
        <textarea
          ref={box}
          data-ask=""
          rows={1}
          value={live ? live.shown : text}
          readOnly={!!live}
          onChange={(event) => {
            onText(event.target.value);
            setCaret(event.target.selectionStart);
          }}
          onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
          onKeyDown={onKey}
          maxLength={2000}
          aria-label={t("chat.box.message")}
          aria-autocomplete="list"
          aria-controls={listing ? listId : undefined}
          aria-activedescendant={listing && found[at] ? `${listId}-${at}` : undefined}
          placeholder={voice.writing || live ? "" : hint}
          className={cn("block w-full resize-none overflow-hidden bg-transparent text-(length:--fs-name) leading-5 outline-none placeholder:text-muted-foreground", live && "text-transparent caret-transparent")}
        />
        {live && (
          <div aria-hidden className="pointer-events-none absolute inset-0 text-(length:--fs-name) leading-5 break-words whitespace-pre-wrap">
            {live.before}
            {live.committed}
            <span className="text-muted-foreground">{live.tentative}</span>
          </div>
        )}
        {/* In place of the hint while the box is empty; under your words when you wrote some, where what you said will go. */}
        {voice.writing && <span className={cn("shimmer-text pointer-events-none text-(length:--fs-name) leading-5", (live?.shown ?? text) ? "block" : "absolute top-0 left-0")}>{t("chat.voice.writing")}</span>}
      </div>
    </ScrollArea>
  );
  const send = (
    <Tip label={t(busy ? "chat.box.stopAgent" : "chat.box.send")}>
      <Button type="submit" size="icon-sm" aria-label={t(busy ? "chat.box.stop" : "chat.box.send")} disabled={busy ? stopping : empty || !!blocked || text === early} className="relative">
        <motion.span className="absolute inset-0 grid place-items-center" initial={false} animate={busy ? { opacity: 0, scale: 0.5, rotate: 45 } : { opacity: 1, scale: 1, rotate: 0 }} transition={{ duration: 0.22, ease: EASE_FLUID }}>
          <ArrowUp />
        </motion.span>
        <motion.span className="absolute inset-0 grid place-items-center" initial={false} animate={busy ? { opacity: 1, scale: 1, rotate: 0 } : { opacity: 0, scale: 0.5, rotate: -45 }} transition={{ duration: 0.22, ease: EASE_FLUID }}>
          <Square fill="currentColor" strokeWidth={0} />
        </motion.span>
      </Button>
    </Tip>
  );
  const mic = voice.on && (
    <>
      <Tool label={t("chat.voice.speak")} shortcut="talk" render={<Button ref={micButton} type="button" variant="quiet" size="icon-sm" disabled={busy || voice.writing} onPointerDown={voice.onPointerDown} onClick={voice.onClick} />}>
        <Mic size={16} />
      </Tool>
      <Popover open={voice.note} onOpenChange={(open) => !open && voice.closeNote()}>
        <PopoverContent anchor={micButton} side="top" align="end" sideOffset={8} className="w-auto px-3 py-2 text-[13px] leading-5 whitespace-nowrap">
          <p>
            {drawn("chat.voice.pickModel", {
              page: (
                <Link href="/settings/voice" className="font-medium underline underline-offset-4">
                  {t("chat.voice.page")}
                </Link>
              ),
            })}
          </p>
        </PopoverContent>
      </Popover>
    </>
  );
  const choiceMenu = choice && (
    <div className="flex min-w-0 items-center">
      <ChoiceMenu choice={choice} onChoice={onChoice} onOpenChange={setChoosing} />
      <AskMenu choice={choice} onChoice={onChoice} onOpenChange={setChoosing} />
    </div>
  );
  const strip = (className: string) => voice.recording !== null && <VoiceStrip started={voice.recording} level={voice.level} onCancel={voice.cancel} onDone={voice.done} className={className} />;
  // The dock says why it can't send once you use it, not over the machine all the time.
  const tucked = blocked ? dock && (wide || blocked.stays) && blocked.line : note;
  const above = (
    <>
      <AnimatePresence>
        {tucked && !listing && (
          <motion.div
            key="note"
            initial={{ y: "100%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={still ? { duration: 0 } : { duration: 0.36, ease: EASE_FLUID }}
            className={cn("absolute inset-x-3 bottom-full -mb-3 px-3 pt-2.5 pb-[22px]", dock ? "menu" : "pane")}
          >
            {tucked}
          </motion.div>
        )}
      </AnimatePresence>
      {listing && (
        <div id={listId} role="listbox" aria-label={t(mention !== undefined ? "chat.box.things.name" : "chat.commands.name")} className="menu absolute bottom-full left-0 z-20 mb-2 w-full max-w-sm p-1">
          {found.length === 0 && <p className="px-2 py-1.5 text-xs leading-relaxed text-muted-foreground">{t(mention !== undefined ? "chat.box.things.none" : "chat.commands.none")}</p>}
          {mention === undefined && skills.length === 0 && found.length > 0 && <p className="px-2 py-1.5 text-xs leading-relaxed text-muted-foreground">{t("chat.commands.noSkills")}</p>}
          {found.map((row, index) => (
            <div
              key={row.key}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === at}
              data-highlighted={index === at ? "" : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={row.pick}
              className={cn(itemClass, !row.slim && "h-auto flex-col items-start gap-0 py-1.5")}
            >
              <span className={cn("min-w-0 font-medium", row.slim ? "flex-1" : "w-full")}>{row.title}</span>
              <span className={cn("text-xs text-muted-foreground", row.slim ? "shrink-0" : "w-full truncate")}>{row.about}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );

  if (!dock) {
    return (
      <div className="flex flex-col gap-1.5">
        {blocked && <div className="pr-1.5 pl-3.5">{blocked.line}</div>}
        <div className="relative" {...focusMoves}>
          {above}
          <form ref={ref} data-guide="ask" aria-label={t("chat.box.ask")} onSubmit={submit} data-glow={focused ? "" : undefined} className="field-inset glow-ring glow-short relative z-10 flex cursor-text flex-col gap-1 pt-2.5 pr-1.5 pb-1.5 pl-2" onClick={toBox}>
            <div className="flex flex-col gap-2 px-1.5">
              {chips}
              {words}
            </div>
            <div className="relative flex h-7 items-center gap-0.5">
              {recording ? (
                strip("inset-0")
              ) : (
                <>
                  {/* Its last button's blank end may lie over the microphone's, so the whole name of a model fits. */}
                  <div className="-mr-3.5 -ml-0.5 min-w-0">{choiceMenu}</div>
                  <div className="ml-auto flex shrink-0 items-center gap-1 pl-1">
                    {mic}
                    {send}
                  </div>
                </>
              )}
            </div>
          </form>
        </div>
        <ErrorNote>{shownError}</ErrorNote>
      </div>
    );
  }
  return (
    <div className="on-stage flex w-full flex-col items-center gap-2">
      {shownError && <ErrorNote className="veil pointer-events-auto px-3 py-1.5 text-bad">{shownError}</ErrorNote>}
      <div className="pointer-events-auto relative max-w-full" {...focusMoves}>
        {above}
        <motion.form
          ref={ref}
          data-guide="ask" aria-label={t("chat.box.ask")}
          onSubmit={submit}
          onClick={toBox}
          initial={false}
          animate={{ width: wide ? DOCK_WIDE : DOCK_SMALL, height: wide ? "auto" : SMALL_HIGH, borderRadius: wide ? CORNER_WIDE : CORNER_SMALL }}
          transition={still ? { duration: 0 } : OPEN}
          data-glow={wide ? "" : undefined}
          className="menu glow-ring relative z-10 max-w-full cursor-text overflow-clip"
        >
          <motion.div initial={false} animate={{ y: wide ? WIDE_DROP : 0 }} transition={still ? { duration: 0 } : OPEN} onClick={toBox} className={cn("relative pt-2 pl-8.5", wide ? "pr-4 pb-12" : "pr-[92px] pb-2")}>
            <Sparkle aria-hidden size={14} className="pointer-events-none absolute top-[11px] left-3 text-muted-foreground" />
            {wide && chips && <div className="mb-2">{chips}</div>}
            {words}
          </motion.div>
          {wide && !recording && (
            <motion.div {...AFTER_WIDE} className="absolute right-26 bottom-2 left-1.5 flex">
              {choiceMenu}
            </motion.div>
          )}
          {!recording && (
            // Small, the buttons are 26 px and stand 5 px in on every side, so they sit in the middle of the 36 px bar. Wide, they keep 8 px.
            <div className={cn("absolute flex items-center gap-0.5", wide ? "right-2 bottom-2" : "ask-small right-1.25 bottom-1.25")}>
              {/* Small, it shows its key; wide, a way into the chat in the same place. */}
              <span className="relative grid size-7 place-items-center">
                <Faded shown={!wide}>
                  <Keys id="ask" />
                </Faded>
                {wide && onOpen && (
                  <motion.span {...AFTER_WIDE} className="absolute inset-0">
                    <Tip label={t("chat.openWithPast")}>
                      <Button type="button" variant="quiet" size="icon-sm" aria-label={t("chat.open")} onClick={onOpen}>
                        <MessagesSquare size={16} />
                      </Button>
                    </Tip>
                  </motion.span>
                )}
              </span>
              {mic}
              {send}
            </div>
          )}
          {strip("inset-x-2 bottom-2 h-7")}
        </motion.form>
      </div>
    </div>
  );
}

/** Something that fades in after the dock opened wide, and out at once when it closes. */
function Faded({ shown, className, children }: { shown: boolean; className?: string; children: ReactNode }) {
  return (
    <motion.span aria-hidden={!shown} initial={false} animate={{ opacity: shown ? 1 : 0 }} transition={shown ? AFTER_WIDE.transition : { duration: 0.1 }} className={className}>
      {children}
    </motion.span>
  );
}

/**
 * The dock while the chat is shut and Kinora has news: it works, or it ended while you weren't
 * looking. Clicking it opens the chat. The bar flows from it into the card like the bar itself.
 */
export function DockNews({ mark, words, meta, onOpen }: { mark: ReactNode; words: string; meta?: ReactNode; onOpen: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useFlowIn(ref);
  return (
    <motion.button
      ref={ref}
      type="button"
      onClick={onOpen}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={OPEN}
      style={{ width: DOCK_SMALL }}
      className="menu group pointer-events-auto flex h-9 max-w-full shrink-0 items-center gap-2.5 pr-2.5 pl-3.5 text-left text-(length:--fs-name)"
    >
      <span aria-hidden className="grid shrink-0 place-items-center">
        {mark}
      </span>
      <span className="min-w-0 flex-1 truncate">{words}</span>
      {meta && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{meta}</span>}
      <ChevronUp aria-hidden size={16} className="shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" />
    </motion.button>
  );
}

const BARS = 48;
/** A bar's height in quiet, as a part of the tallest, so the wave still shows as a line. */
const LOWEST = 0.12;

/**
 * The recording row, in place of the bar's buttons: throw away, a red dot and the time, the wave of
 * your voice, and the main button to use what you said. No fill of its own, so the bar stays calm.
 * The wave moves left, a bar for each tenth of a second, as tall as you were loud, and the dot
 * swells with your voice. With less motion asked for, both stay still.
 */
function VoiceStrip({ started, level, onCancel, onDone, className }: { started: number; level: RefObject<number>; onCancel: () => void; onDone: () => void; className: string }) {
  const wave = useRef<HTMLSpanElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const [seconds, setSeconds] = useState(0);
  const still = useReducedMotion();
  useEffect(() => {
    done.current?.focus();
    const heights: number[] = Array.from({ length: BARS }, () => LOWEST);
    let smooth = 0;
    const timer = setInterval(() => {
      setSeconds(Math.floor((Date.now() - started) / 1000));
      if (still) return;
      // A little smoothing, so one loud click doesn't jump out, but each word still shows.
      smooth = smooth * 0.35 + level.current * 0.65;
      heights.shift();
      heights.push(LOWEST + (1 - LOWEST) * smooth);
      // Height through `scale` only: a class that sets it too would multiply with it and flatten the wave.
      wave.current?.childNodes.forEach((bar, at) => ((bar as HTMLElement).style.scale = `1 ${heights[at].toFixed(2)}`));
      if (dot.current) dot.current.style.scale = String(1 + smooth);
    }, 100);
    return () => clearInterval(timer);
  }, [started, still, level]);
  return (
    <motion.div
      role="group"
      aria-label={t("chat.voice.recording")}
      className={cn("absolute flex items-center gap-2", className)}
      initial={{ opacity: 0, x: 8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={still ? { duration: 0 } : { duration: 0.28, ease: EASE_FLUID }}
    >
      <Tip label={t("chat.voice.cancel")}>
        <Button type="button" variant="quiet" size="icon-sm" aria-label={t("chat.voice.cancel")} onClick={onCancel}>
          <X size={16} />
        </Button>
      </Tip>
      <span ref={dot} aria-hidden className="size-1.5 shrink-0 rounded-full bg-bad transition-[scale] duration-100 ease-linear" />
      <span className="min-w-8 text-xs text-muted-foreground tabular-nums">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </span>
      <span ref={wave} aria-hidden className="flex h-5 min-w-0 flex-1 items-center gap-[3px] overflow-hidden">
        {Array.from({ length: BARS }, (_, at) => (
          <i key={at} style={{ scale: `1 ${LOWEST}` }} className="h-full max-w-[2px] min-w-0.5 flex-1 bg-foreground transition-[scale] duration-100 ease-linear" />
        ))}
      </span>
      <Tip label={t("chat.voice.use")}>
        <Button ref={done} type="button" size="icon-sm" aria-label={t("chat.voice.use")} onClick={onDone}>
          <Check />
        </Button>
      </Tip>
    </motion.div>
  );
}
