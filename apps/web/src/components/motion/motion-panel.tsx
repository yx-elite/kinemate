"use client";

import { Tip } from "@/components/tip";
import { tourPlaying } from "@/components/tour/tour-meta";
import { addSums, type ChatListed, type ChosenRef, FIRST_CYCLE, messageOf, type MotionFile, newestFor, type ProposalListed, type RunEvent, shownName, sumPrices } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { dateText, t } from "@kinemate/words";
import { cn } from "cn";
import { ArrowDown, ChevronLeft, CircleAlert, Clock, Crosshair, History, Play, ScanEye, Sparkle, Square, SquarePen, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type ReactNode, type Ref, type RefObject, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { z } from "zod";
import { useBuilder } from "@/components/builder-state";
import { RecordingCard } from "@/components/guide/recording-card";
import { useGuideRun } from "@/components/guide/use-guide-run";
import { DeleteButton } from "@/components/delete-button";
import { ErrorDetails } from "@/components/error-details";
import { SearchField } from "@/components/search-field";
import { PanelHead, usePanel } from "@/components/model/panel";
import { CARD_TITLE } from "@/components/model/stage-card";
import { menuOpen, typing } from "@/components/model/stage-tools";
import { StatusDot } from "@/components/status-dot";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useKept } from "@/hooks/use-kept";
import { afterPaint } from "@/lib/after-paint";
import { moduleChanged } from "@/lib/module-signals";
import { same } from "@/hooks/use-new-saved";
import { byDay, timeText } from "@/lib/when";
import { api } from "@/lib/api";
import { windowId } from "@/lib/window-id";
import { moduleApi } from "@/lib/hrefs";
import { endShort, endText, secondsText, tokensText, totalUsdText, usdText } from "@/lib/run-text";
import Link from "next/link";
import { sayWhyNotSent } from "./answers";
import { AskStack } from "./ask-card";
import { allAsked, askedText, type ChatItem, type ChatState, changeWaiting, chatOf, newestLook, newestTurn } from "./chat-items";
import { ChatSteps, ChosenChips, preloadRichText, Thinking, Ticking, WorkingMark, YouSaid } from "./chat-steps";
import { actsOf, cycleOfChange, cycleOfTurn, type KinoraAct, type PendingChange } from "./kinora-act";
import { kinoraActing } from "./timeline/kinora-cursor";
import { landChip } from "./land-chip";
import { land } from "./message-flight";
import { useAgentChoice } from "./agent-choice";
import { barMoves, DockNews, editKey, type Mention, type Message, PromptBar } from "./prompt-bar";
import { type Refs, RefsProvider } from "./ref-mark";
import { useTourHere } from "@/components/tour/suggested-tour";
import { asksText } from "./change-words";
import { deleteChats } from "./delete-chats";
import { aboutIn, type Chosen, chosenAgain, chosenKey, isRef, isThing, numberFor, pathsOf, refsOf, settle, splitChosen, type Thing, thingKey, topMatches, withSince } from "./refs";
import { sayNotRewound } from "./rewind";
import { repeatedAsk, sameWords, skillName } from "./skill-words";
import { SkillNote, type SkillNoteState, useSkills } from "./skills";
import { ProposalView, type Shown } from "./proposal-view";
import { FOLLOW_EVERY_MS, showLook, useFollow } from "./use-follow";
import { type Followed, useChats, usePastChat, useProposals, useRun } from "./use-run";
import { useWaiting } from "./use-waiting";
import { endsFor, WaitingTray } from "./waiting-tray";
import { useBlocked } from "@/components/provider/ai-line";
import { useProviderStatus } from "@/components/provider/ai-status";
import { ConnectAi, type Connecting } from "@/components/provider/connect-ai";
import { useSavedChoices } from "@/components/saved-choices";
import { ENGINES } from "@/lib/agent";
import { EASE_FLUID } from "@/lib/glide";

import { type ChatHandle, MOTION_WIDTH, useMotionWidth } from "./motion-width";

export { type ChatHandle, MOTION_WIDTH, useMotionWidth };

type Tool = Extract<ChatItem, { kind: "tool" }>;

/** The things a chat points at so far: those of your turns. */
const chatRefsOf = ({ items }: Pick<ChatState, "items">) => refsOf(items.flatMap((item) => (item.kind === "you" ? [item] : [])));

/** A part or sub-assembly the @ list offers: its path and its name, as the parts tree shows it. */
export type Listed = { path: string; name: string; kind: "assembly" | "part" };
/** How many rows the @ list shows at most. */
const MOST_MENTIONS = 8;
/** How many numbered things one message takes at most, as the helper does: each gets a chip, a pin and a number, and more would say nothing. */
const MOST_REFS = 20;

type Props = {
  workspaceId: string;
  moduleId: string;
  view: RefObject<PreviewHandle | null>;
  /** Your next message and the edits of older ones, from `useMessage`. */
  message: Message;
  /** Marks parts in 3D, such as one moving group, or none. */
  onMark: (paths: readonly string[]) => void;
  /** Whether the card shows its own title. Not in a drawer, which has one. */
  titled?: boolean;
  /** Whether the chat card, or its drawer on a phone, is open. Shut, it keeps what you were writing. */
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** The place at the bottom of the stage where the bar waits while the card is shut. None on a phone. */
  dock: HTMLElement | null;
  /** Tells whether you use the bar on the dock now, so the stage clears its cards away. */
  onEngage?: (engaged: boolean) => void;
  /** Hears when a card of Kinora's that waits for you stands over the bar at the foot of the stage, and when it goes. */
  onAsks?: (asks: boolean) => void;
  /** Hears what AI runs handed in, newest first, each time the list is read. */
  onProposals?: (proposals: readonly ProposalListed[]) => void;
  /** Lets the stage open the chat about one thing, such as the chosen step. */
  handle?: Ref<ChatHandle>;
  /** Counts the clicks beside the machine: each one leaves no row of the chat chosen. */
  clears?: number;
  /** The workspace's and module's names, a hint for the speech model. */
  names?: readonly string[];
  /** What moves on the timeline now, which names the steps of Kinora's changes. */
  motion?: MotionFile | null;
  /** The open cycle of a module with several: your message is about it. */
  cycle?: string;
  /** Hears what Kinora does on the timeline as its run goes on: never what it did before the page read the chat. */
  onAct?: (act: KinoraAct) => void;
  /** Hears the change that waits for your Accept, for its preview, or null when none waits. */
  onPending?: (change: PendingChange | null) => void;
  /** The machine's parts and sub-assemblies, which the @ list offers after its belts and groups. */
  listed?: readonly Listed[];
  /** Hears the numbered things to pin in 3D, and the number under the pointer in the chat, if any. */
  onRefs?: (refs: readonly ChosenRef[], lit: number | null) => void;
  /** Opens the card of a new motion, for making one without Kinora. None where the page can't make one now. */
  onAddMotion?: () => void;
};

const NO_MESSAGES: NonNullable<Followed>["waiting"] = [];
const NO_ITEMS: readonly ChatItem[] = [];
const NO_NAMES: readonly string[] = [];

/** What stands in the box: the chips over it and your words. */
type Box = { chips: readonly Chosen[]; draft: string };

type Page = { kind: "now" } | { kind: "chats" } | { kind: "chat"; id: string };

/**
 * The chat with Kinora, on every page with the 3D view. Kinora finds what moves (**Find what
 * moves**, or `/find` with a hint), and answers questions about the machine. Each message after the
 * first goes on in the same chat, until **New chat**.
 *
 * While the card is shut, a small bar waits on the dock at the bottom of the stage. Once you send,
 * the bar flows into the card, and the card shows each turn as it goes: what you sent, then
 * Kinora's run, with its questions, and what it handed in. Shut the card and the bar flows back to the dock; while Kinora works, or once
 * it ended while the card was shut, the dock says so instead, and opens the card when clicked.
 *
 * The camera follows what Kinora looks at while the card is open, unless you turn Follow off. Past
 * chats on this computer open again, read-only, and Replay walks the camera through one. Only the
 * builder asks Kinora and answers it. Everyone else sees the newest proposal.
 */
export function MotionPanel({ workspaceId, moduleId, view, message: { draft: draftStore, chips, setChips, edits }, onMark, titled = true, open, onOpen, onClose, dock, onEngage, onAsks, onProposals, handle, clears = 0, names, motion, cycle, onAct, onPending, listed, onRefs, onAddMotion }: Props) {
  const { canEdit } = useBuilder();
  const router = useRouter();
  const run = useRun(workspaceId, moduleId);
  const { followed } = run;
  const tour = useTourHere();
  const [page, setPage] = useState<Page>({ kind: "now" });
  /** The run you put aside with **New chat**, so the bar waits for a new one. */
  const [putAside, setPutAside] = useState<string>();
  /**
   * What you sent, while Kinemate starts Kinora and before its turn shows: in chat `id`, which had
   * `turns` turns before it. With `cut`, you rewound the chat to that turn, so the chat shows only
   * what came before it.
   */
  const [sent, setSent] = useState<{ message: string; find: boolean; id?: string; turns: number; cut?: number; chips?: Chosen[] }>();
  /** The number under the pointer in the chat's words, whose pin lights up in 3D. */
  const [lit, setLit] = useState<number | null>(null);
  /** The words you sent before the page knew the chat here: they wait in the bar, and go as soon as it does. */
  const [early, setEarly] = useState<string>();
  const [startError, setStartError] = useState<string>();
  const [choice, changeChoice] = useAgentChoice();
  const noAi = useNoAi();
  /** What the guide asks of the chat here: that it opens, and that Detect motion plays the sample's recording. */
  const guided = useGuideRun(moduleId);
  /** The list of AIs, while it is open over the machine. */
  const [connecting, setConnecting] = useState<Connecting | null>(null);
  const blocked = useBlocked(setConnecting);
  const { skills, save: saveSkill } = useSkills();
  const [followKept, keepFollow] = useKept("km-motion-follow");
  const follow = followKept !== "off";
  const [seeKept, keepSee] = useKept("km-motion-see-through");
  const see = seeKept !== "off";
  const { focus, shown, showTool, showParts } = useShowing(view, onMark, see, clears);
  /** The chat's scrolling box, and whether it shows its newest words. */

  const chat = useMemo(() => (followed ? chatOf(followed.events, undefined, followed.run.id) : undefined), [followed]);
  // Between two turns that follow each other by themselves, the chat still goes on.
  const ended = (chat?.end !== undefined || chat?.rewound === true) && followed?.run.ended === true;
  const turns = chat?.turns ?? 0;
  const handedIn = chat?.items.filter((item) => item.kind === "proposal").length ?? 0;
  // Read again each time a turn starts, hands in or ends.
  const again = `${followed?.run.id}:${turns}:${handedIn}:${ended}`;
  const proposals = useProposals(workspaceId, moduleId, again);
  useEffect(() => proposals && onProposals?.(proposals), [proposals, onProposals]);
  /** How many chats you deleted here, so the list is read again after each. */
  const [deleted, setDeleted] = useState(0);
  const chats = useChats(workspaceId, moduleId, `${again}:${deleted}`);
  const onDeleted = () => setDeleted((count) => count + 1);
  /** The past chat you chose to go on in: its page stays until the helper shows it as the chat here. */
  const [opening, setOpening] = useState<string>();
  const current = followed && followed.run.id !== putAside ? followed : null;
  const going = current !== null && !ended;
  /** The recorded run that plays now, in place of Kinora's. */
  const playing = going ? chat?.recorded : undefined;
  const still = useReducedMotion();
  /** The messages you wrote while Kinora works, or that she never got to. */
  const line = useWaiting(current?.waiting ?? NO_MESSAGES, chat?.items ?? NO_ITEMS, { change: run.change, letGoLast: run.letGoLast, sendNow: run.sendNow });
  // Your words fly from the box to the line, and from there to the chat, once both are drawn.
  const inLine = line.rows.map(({ id }) => id).join();
  useLayoutEffect(land, [followed, inLine]);
  /** The things the chat's saved messages point at, also those that wait. */
  const savedRefs = useMemo(() => (current && chat ? refsOf([{ refs: chatRefsOf(chat) }, ...current.waiting]) : []), [current, chat]);
  /** The things the chat on screen points at so far: those, also in a message on its way to it, and with the chips that wait, every numbered thing there is now. */
  const chatRefs = useMemo(() => refsOf([{ refs: savedRefs }, { refs: sent?.chips?.filter(isRef) }]), [savedRefs, sent]);
  const allRefs = useMemo(() => refsOf([{ refs: chatRefs }, { refs: chips.filter(isRef) }]), [chatRefs, chips]);
  const latest = useRef({ chips, savedRefs });
  useEffect(() => {
    latest.current = { chips, savedRefs };
  }, [chips, savedRefs]);
  /** A thing with its number: the one it has in this chat already, or the next. */
  const numbered = (thing: Thing, taken: readonly ChosenRef[]): ChosenRef => ({ ...thing, n: numberFor(thing, taken) });
  // Once the turn you sent shows, it tells its own story.
  if (sent?.id !== undefined && followed?.run.id === sent.id && turns > sent.turns) setSent(undefined);
  /** The turn you saw going here, and whether you saw how it ended: the dock has news until you do. */
  const [watched, setWatched] = useState<{ turn: string; seen: boolean }>();
  const turn = current && `${current.run.id}:${turns}`;
  if (going && turn && watched?.turn !== turn) setWatched({ turn, seen: false });
  /** Whether the chat was open yet. The newest proposal can be hundreds of rows, so it is drawn only for someone who looks. */
  const [looked, setLooked] = useState(open);
  if (open && !looked) setLooked(true);
  // Load Markdown and KaTeX once the chat opens so replies render immediately without shifting cards below them.
  useEffect(() => {
    if (looked) void preloadRichText().catch(() => {});
  }, [looked]);
  if (open && ended && watched?.turn === turn && watched && !watched.seen) setWatched({ ...watched, seen: true });
  const fresh = ended && current !== null && watched?.turn === turn && !watched.seen;
  /** When the newest turn started, for the clock that counts up. */
  const turnStart = current ? Date.parse(current.run.startedAt) + (chat?.turnAt ?? 0) * 1000 : 0;

  // What Kinora does on the timeline as it goes: only events that came after the page first read the run.
  const seen = useRef<{ run: string; events: RunEvent[] }>(undefined);
  useEffect(() => {
    if (!followed) return;
    const was = seen.current;
    seen.current = { run: followed.run.id, events: followed.events };
    if (!was || was.run !== followed.run.id) return;
    const added = followed.events.slice(was.events.length);
    // A rewind put another machine under this page, and under every other window that shows the chat: all of it is read again.
    if (added.some((event) => event.type === "rewound" || event.type === "rewind-undone")) {
      router.refresh();
      moduleChanged();
    }
    if (onAct) for (const act of actsOf(was.events, added, followed.run.id)) onAct(act);
  }, [followed, onAct, router]);
  /** The change that waits for your Accept, whose preview the timeline shows. */
  const pending = current && chat ? changeWaiting(chat) : undefined;
  useEffect(() => onPending?.(pending ? { steps: pending.steps, groups: pending.groups, shots: pending.shots, hides: pending.hides, tour: pending.tour, cycle: cycleOfTurn(current!.events) } : null), [pending?.id, onPending]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onPending?.(null), [onPending]);
  /** What Kinora waits on you for. While the chat is shut, a card with it stands over the bar at the foot of the stage. */
  const asked = going && canEdit && chat ? allAsked(chat) : [];
  const asks = dock !== null && !open && asked.length > 0;
  useEffect(() => {
    onAsks?.(asks);
    return () => onAsks?.(false);
  }, [asks, onAsks]);

  const look = going && open && page.kind === "now" ? newestLook(chat?.items ?? []) : undefined;
  useFollow(view, look, follow, see);
  // What Kinora looks at is marked as it goes, when the camera follows.
  useEffect(() => {
    if (look && follow) onMark(look.paths);
  }, [look?.key, follow]); // eslint-disable-line react-hooks/exhaustive-deps

  // The pins in 3D: every numbered thing of the chat while it shows, else only those that wait above the bar.
  const pinned = open && page.kind === "now" ? allRefs : chips.filter(isRef);
  const pinnedKey = JSON.stringify(pinned);
  useEffect(() => onRefs?.(pinned, lit), [pinnedKey, lit, onRefs]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onRefs?.([], null), [onRefs]);
  const refsShown: Refs = { refs: allRefs, onLit: setLit, onGo: (ref) => showParts({ key: `ref:${ref.n}`, paths: [...pathsOf(ref, motion)] }) };

  /** Goes on in past chat `id`: it becomes the chat here, and the box takes your words. */
  const continueChat = async (id: string) => {
    if (followed?.run.id !== id) {
      const opened = await api.post(moduleApi(workspaceId, moduleId, `ai/chats/${id}`), z.unknown(), { window: windowId() }).then(
        () => true,
        (failure: Error) => void toast.error(failure.message),
      );
      if (!opened) return;
    }
    setOpening(id);
  };
  // Once the helper shows the chat you chose, it is the chat on screen, and the box takes your words.
  const [continued, setContinued] = useState(0);
  if (opening !== undefined && followed?.run.id === opening) {
    setOpening(undefined);
    setPutAside(undefined);
    setPage({ kind: "now" });
    setContinued(continued + 1);
  }
  useEffect(() => {
    if (continued > 0) document.querySelector<HTMLTextAreaElement>("[data-ask]")?.focus();
  }, [continued]);

  /** A docked chat stays while you press Escape: only a floating one shuts with it. */
  const { side } = usePanel();
  const openChat = () => {
    barMoves();
    onOpen();
  };
  const closeChat = () => {
    barMoves();
    onClose();
  };
  const openForGuide = useEffectEvent(() => !open && openChat());
  useEffect(() => {
    if (guided.opens) openForGuide();
  }, [guided.opens]);
  /** While the card is shut, the bar on the dock takes the words and opens wide; the card opens only when the dock shows news instead of the bar, or there is no dock. */
  const showBox = () => {
    if (!open && !(dock && docksBar)) openChat();
  };
  /** Once the box is drawn where it now stands, it takes the keys, at the end of the words. */
  const focusBox = () =>
    requestAnimationFrame(() => {
      const box = document.querySelector<HTMLTextAreaElement>("[data-ask]");
      box?.focus();
      box?.setSelectionRange(box.value.length, box.value.length);
    });
  useImperativeHandle(handle, () => ({
    ask(asked) {
      // Those that wait already count too, each once.
      const refs = new Set([...chips.filter(isRef), ...asked.filter(isThing)].map(chosenKey));
      if (refs.size > MOST_REFS) return void toast.error(t("model.menu.tooMany", { count: MOST_REFS }));
      // Chips chosen before stay, so you can ask about several; what you typed stays too. One you choose again
      // goes last and keeps its number, which your words may name.
      setChips((before) => asked.reduce<Chosen[]>((chosen, one) => [...chosen.filter((chip) => chosenKey(chip) !== chosenKey(one)), isThing(one) ? numbered(one, [...chatRefs, ...chosen.filter(isRef)]) : one], before));
      setPage({ kind: "now" });
      showBox();
      const taken = [...chatRefs, ...chips.filter(isRef)];
      for (const one of asked) {
        if (!isThing(one)) continue;
        const ref = numbered(one, taken);
        taken.push(ref);
        landChip(ref.n, still === true);
      }
      focusBox();
    },
    write(words) {
      draftStore.add(words);
      setPage({ kind: "now" });
      showBox();
      focusBox();
    },
  }));
  // Escape shuts the open card, before the stage hears it, so a chosen part stays chosen. A menu or
  // dialog on top, the list of commands or a tour that plays takes its own Escape first.
  const shut = useEffectEvent((event: KeyboardEvent) => {
    // While Kinora's cursor acts, Escape skips it instead.
    if (event.key !== "Escape" || event.defaultPrevented || menuOpen() || tourPlaying() || kinoraActing() || document.querySelector('[role="listbox"]')) return;
    event.preventDefault();
    closeChat();
  });
  useEffect(() => {
    if (!open || side !== null) return;
    const press = (event: KeyboardEvent) => shut(event);
    window.addEventListener("keydown", press, { capture: true });
    return () => window.removeEventListener("keydown", press, { capture: true });
  }, [open, side]);
  // Press / to ask: the bar on the dock opens wide, or the one in the card takes the words.
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || typing(event.target) || menuOpen()) return;
      const box = document.querySelector<HTMLTextAreaElement>("[data-ask]");
      if (!box) return;
      event.preventDefault();
      box.focus();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);

  /**
   * Sends a message: the next turn of the current chat, once its turn ended, or a new chat. With
   * `edited`, it rewinds the current chat to that message and sends it again with your new words: the
   * messages after it are gone, and Kinora stops first if it still works.
   */
  const send = ({ message: words, find, recorded }: { message: string; find: boolean; recorded?: boolean }, edited?: Extract<ChatItem, { kind: "you" }>, now = false) => {
    const editing = current !== null && chat !== undefined && edited !== undefined;
    // Until the chat here is read, a message would start a new one beside it: the words wait in the bar.
    if (followed === undefined) return setEarly(draftStore.get());
    if (sent || rewinding || (!find && !words)) return;
    if (going && !editing) return sendWhileWorking(words, find, now);
    // With no AI yet, sending asks for one first. Your words stay in the box.
    if (noAi && !recorded) return setConnecting({});
    const typed = draftStore.get();
    const aside = putAside;
    const onward = current && (ended || editing) ? current.run.id : undefined;
    // An edited message is sent again with what it was about: the chips above the bar belong to the message you write now.
    // Those get their numbers for the chat they go to, and your words go along.
    const { chips: about, draft: message } = editing ? { chips: chosenAgain(aboutIn(cycle, edited), words, allRefs, chatRefsOf({ items: before(chat.items, edited.turn) })), draft: words } : settle(chips, onward ? chatRefs : [], words);
    const { steps, shots, refs } = splitChosen(about);
    setStartError(undefined);
    setSent({ message, find, id: editing ? undefined : onward, turns: editing ? edited.turn : onward ? turns : 0, cut: editing ? edited.turn : undefined, ...(about.length > 0 && { chips: about }) });
    if (!editing) setChips([]);
    if (!onward) setPutAside(current?.run.id ?? putAside);
    setPage({ kind: "now" });
    if (!editing) draftStore.set("");
    if (!open) openChat();
    post({ message, find, chat: onward, ...(editing && { from: edited.turn }), steps, shots, refs, ...(recorded && { recorded }) }).then(
      ({ id }) => setSent((now) => now && { ...now, id }),
      (failed: unknown) => {
        setSent(undefined);
        setPutAside(aside);
        // Its box opens again with your new words.
        if (editing) edits.set(editKey(current.run.id, edited), message);
        else backInBox({ chips, draft: typed });
        setStartError(failed instanceof Error ? failed.message : t("chat.start.cantStart"));
      },
    );
  };
  /** Posts a message with what is open now. The 3D view may still have to look along the tour, which holds the page up: your message shows first. */
  const post = async ({ steps, shots, refs, ...message }: Parameters<typeof run.start>[0]) => {
    await afterPaint();
    const line = tour?.sent();
    return run.start({ ...message, ...(steps?.length && { steps }), ...(shots?.length && { shots }), ...(refs?.length && { refs }), ...(line && { line }), ...(cycle && { cycle }) }, choice);
  };
  /** Puts a message that couldn't be sent back into the box, before what you wrote since. Without the numbers of the refused message itself: they were given for a turn that never was. */
  const backInBox = (box: Box) => fillBox(withSince(box, boxNow(), latest.current.savedRefs));
  /** Your message while Kinora works waits in the line for her. `now`: she skips or stops what she does and reads it first. */
  const sendWhileWorking = (words: string, find: boolean, now: boolean) => {
    const typed = draftStore.get();
    const { chips: about, draft: message } = settle(chips, chatRefs, words);
    const { steps, shots, refs } = splitChosen(about);
    setStartError(undefined);
    // About another cycle than hers, or to find what moves: it needs its own turn, so no question is skipped and no change rejected for it.
    const own = find || (cycle ?? FIRST_CYCLE) !== cycleOfTurn(current!.events);
    const { waits } = endsFor({ goes: own ? "next-turn" : "next-answer" }, { going, asked });
    line.add({ message, find, effort: choice.effort, ask: choice.ask, steps, shots, refs, ...(own && { goes: "next-turn" }) }, (id) => post({ id, message, find, chat: current!.run.id, steps, shots, refs }), now, waits).catch((failed: unknown) => {
      backInBox({ chips, draft: typed });
      setStartError(failed instanceof Error ? failed.message : t("chat.start.cantStart"));
    });
    setChips([]);
    draftStore.set("");
  };
  /** Whether a rewind, or its Undo, is on its way. */
  const [rewinding, setRewinding] = useState(false);
  /** What stood in the box before each rewind of this page's that put a message back into it, and what then stood there: its Undo puts the first back unless you changed it since. */
  const boxes = useRef<{ was: Box; now: Box }[]>([]);
  const boxNow = (): Box => ({ chips: latest.current.chips, draft: draftStore.get() });
  const fillBox = ({ chips, draft }: Box) => {
    setChips([...chips]);
    draftStore.set(draft);
  };
  /**
   * Rewinds the machine to just before the message of turn `turn`, and the chat too unless `keepsChat`: then the message
   * stands in the box again, with what it was about, over the words that were there. The chat's news shows the rest.
   */
  const rewindTo = (turn: number, keepsChat: boolean) => {
    const item = chat?.items.find((item) => item.kind === "you" && item.turn === turn);
    if (item?.kind !== "you" || rewinding) return;
    const earlier = chatRefsOf({ items: before(chat!.items, turn) });
    setRewinding(true);
    run
      .rewind({ turn, keepsChat })
      .then(() => {
        if (keepsChat) return;
        const was = boxNow();
        const now = withSince({ chips: chosenAgain(aboutIn(cycle, item), item.message, [], earlier), draft: item.find ? `/find ${item.message}`.trim() : item.message }, was, earlier);
        boxes.current.push({ was, now });
        fillBox(now);
        focusBox();
      })
      .catch(sayNotRewound)
      .finally(() => setRewinding(false));
  };
  const undoRewind = async ({ id, keepsChat }: { id: string; keepsChat: boolean }) => {
    await run.rewind({ undo: id });
    const box = keepsChat ? undefined : boxes.current.pop();
    if (box && same(box.now, boxNow())) fillBox(box.was);
  };
  /** Takes back a change of Kinora's, or all of them: each in the cycle it was made in. */
  const undo = async (change?: string) => {
    const of = cycle && cycleOfChange(followed!.events, change);
    const after = await run.undo(change, of);
    // All of them may be in several cycles: then the file is read again.
    onAct?.({ kind: "motion", key: `undo:${Date.now()}`, ...(of ? { cycle: of } : { after }) });
  };
  const known = followed !== undefined;
  const sendEarly = useEffectEvent((words: string) => {
    setEarly(undefined);
    // Words you changed since wait for you to send them.
    if (draftStore.get() === words) send(messageOf(words));
  });
  useEffect(() => {
    if (!known || early === undefined) return;
    const soon = setTimeout(() => sendEarly(early));
    return () => clearTimeout(soon);
  }, [known, early]);
  const newChat = () => {
    // A new chat counts from 1 again: the chips that wait and your words are numbered anew.
    const settled = settle(chips, [], draftStore.get());
    setChips(settled.chips);
    draftStore.set(settled.draft);
    setPutAside(current?.run.id);
    setSent(undefined);
    setStartError(undefined);
    setPage({ kind: "now" });
  };
  // A hint asked again and again this week is offered as a skill, until you save it or put it off.
  const [putOffKept, keepPutOff] = useKept("km-skill-put-off");
  const putOff = useMemo(() => keptList(putOffKept), [putOffKept]);
  const [mountedAt] = useState(Date.now);
  const ask = canEdit && skills ? repeatedAsk(chats ?? [], skills, putOff, mountedAt) : undefined;
  /** The skill you said yes to: on its way, then saved, until the note goes away. */
  const [keeping, setKeeping] = useState<{ name: string; saved: boolean }>();
  useEffect(() => {
    if (!keeping?.saved) return;
    const timer = setTimeout(() => setKeeping(undefined), 5000);
    return () => clearTimeout(timer);
  }, [keeping]);
  const noteState: SkillNoteState | undefined = keeping ? { kind: keeping.saved ? "saved" : "saving", name: keeping.name } : ask && { kind: "offer", ...ask };
  const note = noteState && (
    <SkillNote
      state={noteState}
      onNotNow={() => ask && keepPutOff(JSON.stringify([...putOff, sameWords(ask.hint)]))}
      onYes={() => {
        if (!ask) return;
        const name = skillName(ask.hint, skills?.map((skill) => skill.name) ?? []);
        setKeeping({ name, saved: false });
        saveSkill(name, ask.hint).then(
          () => setKeeping({ name, saved: true }),
          (failed: unknown) => {
            setKeeping(undefined);
            sayWhyNotSent(failed);
          },
        );
      }}
    />
  );
  /** The @ list: the belts and groups whose name has what you typed, then the parts, those that start with it first. */
  const mentionsFor = (typed: string): Mention[] => {
    const asked = typed.toLowerCase();
    const out: Mention[] = [];
    for (const group of topMatches(motion?.groups ?? [], asked, MOST_MENTIONS)) {
      out.push({ thing: { mover: group.id, words: group.name }, kind: t("chat.box.things.movingGroup") });
    }
    if (out.length < MOST_MENTIONS) {
      for (const belt of topMatches(motion?.belts ?? [], asked, MOST_MENTIONS - out.length)) {
        out.push({ thing: { mover: belt.id, words: belt.name }, kind: t("chat.box.things.belt") });
      }
    }
    if (out.length < MOST_MENTIONS) {
      for (const part of topMatches(listed ?? [], asked, MOST_MENTIONS - out.length)) {
        out.push({ thing: { path: part.path, words: part.name }, kind: t(`chat.box.things.${part.kind}`) });
      }
    }
    return out.map((found) => ({ ...found, n: allRefs.find((ref) => thingKey(ref) === thingKey(found.thing))?.n }));
  };
  const bar = (where: "card" | "dock") => (
    <PromptBar
      draft={draftStore}
      busy={going}
      where={where}
      asks={current && ended && turns > 0 ? "followUp" : "first"}
      error={startError}
      onSend={(now) => send(messageOf(draftStore.get()), undefined, now)}
      onStop={run.stop}
      blocked={blocked}
      early={early}
      choice={noAi ? undefined : choice}
      onChoice={changeChoice}
      skills={skills ?? []}
      tray={line.rows.length > 0 && <WaitingTray key="waiting" line={line} going={going} asked={asked} names={names ?? NO_NAMES} edits={edits} onLeftOver={(words) => draftStore.add(words)} />}
      note={where === "dock" && line.rows.length > 0 ? <NotSentYet count={line.rows.length} onOpen={openChat} /> : note}
      onWide={where === "dock" ? onEngage : undefined}
      onOpen={where === "dock" ? openChat : undefined}
      names={names}
      chips={chips.length > 0 ? <ChosenChips chips={chips} onRemove={(key) => setChips((before) => before.filter((chip) => chosenKey(chip) !== key))} /> : undefined}
      mentions={mentionsFor}
      numbers={allRefs.map((ref) => ref.n)}
      onMention={(thing) => {
        const ref = numbered(thing, allRefs);
        if (!chips.some((chip) => chosenKey(chip) === thingKey(thing))) {
          setChips([...chips, ref]);
          landChip(ref.n, still === true);
        }
        return ref.n;
      }}
    />
  );
  const asking = followed !== undefined && canEdit;
  /** Whether the dock shows the bar now, not news of Kinora's run. */
  const docksBar = canEdit && !going && !(fresh && chat?.end);

  /** What Kinora found last, for the open cycle of a module with several. */
  const newest = cycle ? newestFor(proposals ?? [], cycle) : proposals?.[0];

  /** What waits at the bottom of the stage while the card is shut. */
  const docked = () => {
    if (going) {
      return (
        <div className="flex w-full flex-col items-center gap-2">
          <AskStack waiting={asked} chatStart={Date.parse(current.run.startedAt)} motion={motion ?? null} onAnswer={run.answer} onPermit={run.permit} onDecide={run.decide} onOpen={openChat} />
          <DockNews mark={<WorkingMark />} words={pending && !canEdit ? asksText(pending) : t(asked.length > 0 ? "chat.ask.needsAnswer" : playing ? "guide.recording.name" : "chat.news.working")} meta={line.rows.length > 0 ? t("chat.waiting.count", { count: line.rows.length }) : <Ticking from={turnStart} />} onOpen={openChat} />
        </div>
      );
    }
    if (fresh && chat?.end) {
      const bad = chat.end.end !== "done";
      const handedInNow = newestTurn(chat.items).some((item) => item.kind === "proposal");
      const words = bad ? endText(chat.end.end) : t(handedInNow ? "chat.news.foundMoves" : "chat.news.done");
      return <DockNews mark={<RunMark state={bad ? "bad" : "done"} />} words={words} meta={line.rows.length > 0 ? t("chat.waiting.countNotSent", { count: line.rows.length }) : secondsText(chat.end.seconds)} onOpen={openChat} />;
    }
    if (canEdit) return bar("dock");
    if (newest) return <DockNews mark={<Sparkle aria-hidden size={14} className="shrink-0 text-muted-foreground" />} words={t("chat.news.seeFound")} onOpen={openChat} />;
    // Only the builder asks, but the way into the chat always stands there.
    return <DockNews mark={<Sparkle aria-hidden size={14} className="shrink-0 text-muted-foreground" />} words={t("common.chat")} onOpen={openChat} />;
  };

  return (
    <RefsProvider value={refsShown}>
    <div className="flex min-h-0 flex-auto flex-col">
      {titled && (
        <PanelHead fold={t("chat.close")} close={t("chat.close")} onClose={closeChat}>
          <h2 className={CARD_TITLE}>{t("chat.title")}</h2>
          {(going || sent) && <WorkingMark />}
          <div className="ml-auto flex items-center gap-1.5">
            <Tip label={t("chat.follow")}>
              <Button variant="quiet" size="icon-sm" aria-label={t("chat.follow")} aria-pressed={follow} onClick={() => keepFollow(follow ? "off" : "on")}>
                <Crosshair size={16} />
              </Button>
            </Tip>
            <Tip label={t("chat.seeThrough")}>
              <Button variant="quiet" size="icon-sm" aria-label={t("chat.seeThrough")} aria-pressed={see} onClick={() => keepSee(see ? "off" : "on")}>
                <ScanEye size={16} />
              </Button>
            </Tip>
            <Tip label={t("chat.past.here")}>
              <Button variant="quiet" size="icon-sm" aria-label={t("chat.past.title")} aria-pressed={page.kind !== "now"} onClick={() => setPage(page.kind === "now" ? { kind: "chats" } : { kind: "now" })}>
                <History size={16} />
              </Button>
            </Tip>
            {canEdit && current && ended && !sent && (
              <Tip label={t("chat.new")}>
                <Button variant="quiet" size="icon-sm" aria-label={t("chat.new")} onClick={newChat}>
                  <SquarePen size={16} />
                </Button>
              </Tip>
            )}
          </div>
        </PanelHead>
      )}
      {page.kind === "chats" && (
        <PastChats workspaceId={workspaceId} moduleId={moduleId} chats={chats} going={going ? current.run.id : undefined} onOpen={(id) => setPage({ kind: "chat", id })} onBack={() => setPage({ kind: "now" })} onNew={canEdit && !going && !sent ? newChat : undefined} onDeleted={onDeleted} />
      )}
      {page.kind === "chat" && (
        <PastChat
          workspaceId={workspaceId}
          moduleId={moduleId}
          id={page.id}
          going={going && current.run.id === page.id}
          view={view}
          onMark={onMark}
          see={see}
          clears={clears}
          proposals={proposals}
          motion={motion}
          onContinue={canEdit ? () => continueChat(page.id) : undefined}
          busy={going && current.run.id !== page.id}
          opening={opening === page.id}
          onBack={() => setPage({ kind: "chats" })}
          onDeleted={() => {
            onDeleted();
            setPage({ kind: "chats" });
          }}
        />
      )}
      {page.kind === "now" && (
        <>
          <ChatScroll stick>
            {followed === undefined && <p className="px-1.5 py-1.5 text-(length:--fs-name) text-muted-foreground">{t("chat.reading")}</p>}
            {current && chat && (
              <ChatSteps
                items={sent?.cut === undefined ? chat.items : before(chat.items, sent.cut)}
                startedAt={Date.parse(current.run.startedAt)}
                live={canEdit && going}
                onAnswer={run.answer}
                onPermit={run.permit}
                focus={focus}
                onTool={showTool}
                proposals={proposals}
                shown={shown}
                onShow={showParts}
                waiting={rewinding && going ? t("chat.rewind.going") : going && !sent && allAsked(chat).length === 0 && !isRunning(chat.items.at(-1)) ? t(current.run.writing ? "chat.status.writing" : "chat.status.thinking") : undefined}
                onEdit={canEdit && !sent && !rewinding ? (item, message) => send({ message, find: item.find }, item) : undefined}
                edits={edits}
                chat={current.run.id}
                rewind={canEdit && !sent && !rewinding ? { look: run.rewindLook, go: rewindTo } : undefined}
                onUndoRewind={canEdit && !sent && !rewinding ? undoRewind : undefined}
                motion={motion}
                onDecide={canEdit && going ? run.decide : undefined}
                onUndo={canEdit ? undo : undefined}
              />
            )}
            {sent && (
              <>
                <div className="flex py-1">
                  <YouSaid message={sent.message} find={sent.find} chips={sent.chips} />
                </div>
                <Thinking words={t("chat.status.starting")} />
              </>
            )}
            {followed !== undefined && !current && !sent && (canEdit ? <Welcome noAi={noAi && !guided.recorded} recorded={guided.recorded} onFind={blocked && !guided.recorded ? undefined : () => send(guided.recorded ? { message: "", find: true, recorded: true } : { message: draftStore.get().trim(), find: true })} onConnect={() => setConnecting({})} onAddMotion={onAddMotion} /> : <OnlyBuilder />)}
            {looked && followed !== undefined && !current && !sent && <Newest proposal={newest} shown={shown} onShow={showParts} />}
          </ChatScroll>
          {chat?.end && ended && chat.end.end !== "done" && chat.end.end !== "stopped" && <EndNote chat={chat} />}
          {asking && open && playing && (
            <div className="shrink-0 px-2">
              <RecordingCard recorded={playing} onSkip={run.skip} />
            </div>
          )}
          {/* The line under it, how the run stands, brings its own room. */}
          {asking && open && !playing && <div className={cn("shrink-0 px-2", !(current && chat && turns > 0) && "pb-2")}>{bar("card")}</div>}
          {current && chat && turns > 0 && <RunStatus chat={going ? { ...chat, end: undefined } : chat} going={going} startedAt={turnStart} />}
        </>
      )}
      {dock && !open && createPortal(docked(), dock)}
      <ConnectAi open={connecting} onClose={() => setConnecting(null)} />
    </div>
    </RefsProvider>
  );
}

/** Behind the bar on the dock: messages that Kinora never got to wait in the chat, where you send them or take them out. */
function NotSentYet({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <p className="flex items-center gap-2 text-xs text-muted-foreground">
      <Clock aria-hidden size={14} className="shrink-0" />
      {t("chat.waiting.countNotSent", { count })}
      <Button variant="link" size="sm" className="-my-1 ml-auto h-6 px-1.5 text-xs text-foreground" onClick={onOpen}>
        {t("chat.open")}
      </Button>
    </p>
  );
}

/** A list of words kept on this browser as JSON, or none when it is missing or broken. */
function keptList(kept: string | undefined | null): string[] {
  try {
    return z.array(z.string()).catch([]).parse(JSON.parse(kept ?? "[]"));
  } catch {
    return [];
  }
}

/**
 * The box a chat scrolls in, the live one and a past one alike. While the newest words are out of
 * sight, a small button at its foot glides back down to them. With `stick` it follows new words.
 */
export function ChatScroll({ stick, children }: { stick?: boolean; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const still = useReducedMotion();
  return (
    <div className="relative flex min-h-0 flex-auto flex-col">
      <ScrollArea className="min-h-0 flex-auto" viewportClassName="flex flex-col" viewportRef={box} fade stick={stick} onBottom={setAtBottom}>
        <div className="flex flex-col gap-2 p-2">{children}</div>
      </ScrollArea>
      <AnimatePresence initial={false}>
        {!atBottom && (
          <motion.div
            key="to-bottom"
            initial={{ opacity: 0, y: 6, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.9 }}
            transition={still ? { duration: 0 } : { duration: 0.2, ease: EASE_FLUID }}
            className="absolute bottom-2 left-1/2 z-10 -translate-x-1/2"
          >
            <Tip label={t("chat.toNewest")}>
              <Button variant="raised" size="icon-sm" aria-label={t("chat.toNewest")} onClick={() => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: still ? "auto" : "smooth" })}>
                <ArrowDown />
              </Button>
            </Tip>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const isRunning = (item: ChatItem | undefined) => item?.kind === "tool" && item.state === "running";

function OnlyBuilder() {
  return <p className="px-1.5 py-1.5 text-(length:--fs-name) leading-relaxed text-muted-foreground">{t("chat.start.onlyBuilder")}</p>;
}

/** Whether no AI is connected yet: as the page was sent, until the helper answered. */
function useNoAi() {
  const { status } = useProviderStatus();
  const { provider } = useSavedChoices();
  return status ? status.state === "not-chosen" : provider === null;
}

type WelcomeProps = {
  noAi: boolean;
  /** Whether **Detect motion** plays the sample's recorded run. */
  recorded: boolean;
  /** Starts Kinora. None while the AI can't run: the line over the box says why. */
  onFind?: () => void;
  onConnect: () => void;
  onAddMotion?: () => void;
};

/**
 * What the card says before a chat starts, with the two ways to motion side by side: Kinora finds it, or you add it
 * yourself, which needs no AI. Before an AI is connected, the first way is to connect one.
 */
function Welcome({ noAi, recorded, onFind, onConnect, onAddMotion }: WelcomeProps) {
  return (
    <section aria-label={t("chat.start.name")} className="flex flex-col gap-1.5 px-1.5 pt-3 pb-2">
      <h3 className="font-heading text-[15px] font-medium tracking-tight">{t("chat.start.title")}</h3>
      <div className="text-(length:--fs-name) leading-relaxed text-muted-foreground">
        <p>{t(noAi ? "chat.start.connect" : "chat.start.about")}</p>
        {onAddMotion && <p>{t("chat.start.byHand")}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1.5">
        {noAi ? (
          <Button data-guide="connect" size="sm" onClick={onConnect}>
            {t("provider.connect.name")}
          </Button>
        ) : (
          <Tip label={t("chat.start.hint")}>
            <Button data-guide="detect" size="sm" onClick={onFind} disabled={!onFind}>
              {t("chat.find.name")}
            </Button>
          </Tip>
        )}
        {onAddMotion && (
          <Button variant="raised" size="sm" onClick={onAddMotion}>
            {t("model.menu.makeMove")}
          </Button>
        )}
        {recorded ? <p className="text-xs text-muted-foreground">{t("guide.recording.name")}</p> : onFind && <RunsOn />}
      </div>
    </section>
  );
}

/** What Kinora runs on: the engine of the AI you use, or the service your own settings send it to. Nothing until one is set up. */
function RunsOn() {
  const { status } = useProviderStatus();
  if (!status || status.state === "not-chosen") return null;
  return <p className="min-w-0 truncate text-xs text-muted-foreground">{(status.state === "ready" && status.runsOn) || t("chat.start.runsOn", { engine: ENGINES[status.kind] })}</p>;
}

/** The newest proposal, read-only, before a chat starts. */
function Newest({ proposal, shown, onShow }: { proposal: ProposalListed | undefined; shown: string | null; onShow: (show: Shown) => void }) {
  if (!proposal) return null;
  return (
    <section aria-label={t("chat.found.newest")} className="-mx-2 -mb-2">
      <p className="px-3 pt-1 pb-1 text-xs text-muted-foreground">
        {t("chat.found.by", { when: dayAndTime(proposal.madeAt), person: shownName(proposal.madeBy) })} · {usdText(proposal.run)}
      </p>
      <ProposalView proposal={proposal} shown={shown} onShow={onShow} />
    </section>
  );
}

/**
 * Why a run stopped before it was done: a note above the bar, where the words have room, with when
 * the plan's limit resets and a way to the usage page.
 */
function EndNote({ chat }: { chat: ChatState }) {
  const { end, limit } = chat;
  if (!end) return null;
  const plan = end.end === "plan-limit";
  return (
    <div className="shrink-0 px-2 pb-2">
      <section aria-label={t("chat.ended.name")} className="pane-inset flex flex-col gap-1 px-3.5 py-3 text-(length:--fs-name)">
        <p className="flex items-center gap-2 font-semibold leading-snug">
          <CircleAlert aria-hidden size={14} className="shrink-0 text-bad" />
          {endText(end.end)}
        </p>
        <p className="text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
          {end.message ?? t(end.end === "time-limit" ? "chat.ended.goesOn" : "chat.ended.kept")}
          {plan && limit?.resetsAt && ` ${t("chat.ended.goOn", { time: timeText(limit.resetsAt) })}`}
        </p>
        {plan && (
          <div className="mt-1.5 flex items-center gap-2">
            <Button variant="raised" size="sm" render={<Link href="/settings/usage" />} nativeButton={false}>
              {t("chat.ended.openUsage")}
            </Button>
            {limit && <span className="ml-auto text-xs text-muted-foreground tabular-nums">{t("chat.ended.used", { percent: Math.round(Math.min(1, limit.used) * 100) })}</span>}
          </div>
        )}
        {end.log && (
          <div className="-ml-2.5 pt-1.5">
            <ErrorDetails title={t("chat.ended.details")} message={end.message ?? endText(end.end)} lines={end.log} />
          </div>
        )}
      </section>
    </div>
  );
}

/**
 * The line under the chat: while the run goes on, how long and what it cost so far; once it ends, how
 * it ended. A run that stopped early says so in a few words here, and why in the note above the bar.
 */
function RunStatus({ chat, going, startedAt }: { chat: ChatState; going: boolean; startedAt: number }) {
  const { cost, end } = chat;
  // A recorded run asked no AI, so it says that instead of a cost.
  const spent = chat.recorded ? t("guide.recording.name") : cost && `${usdText(cost)} · ${tokensText(cost)}`;
  const bad = end !== undefined && end.end !== "done";
  return (
    <div role="status" className="flex min-h-9 shrink-0 flex-wrap items-center gap-x-2 px-3.5 py-1.5 text-xs text-muted-foreground tabular-nums">
      <div className="flex min-w-0 flex-auto items-center gap-2">
        <RunMark state={going ? "going" : bad ? "bad" : "done"} />
        {going && (
          <p className="truncate">
            {t("chat.status.working")} · <Ticking from={startedAt} />
          </p>
        )}
        {end && (
          <p className={cn("truncate", bad ? "text-bad" : "text-foreground")}>
            {bad && end.end !== "stopped" ? `${t("chat.status.stopped")} · ${endShort(end.end)}` : endText(end.end)} · {secondsText(end.seconds)}
          </p>
        )}
      </div>
      {/* On a line of its own where both don't fit on one. */}
      {spent && <span className="ml-auto">{spent}</span>}
      {end?.message && !bad && <p className="basis-full pl-5.5">{end.message}</p>}
    </div>
  );
}

/** How the run stands: a ring with a turning arc while it goes, then a check, or a cross when it didn't end well. */
function RunMark({ state }: { state: "going" | "done" | "bad" }) {
  if (state === "bad") return <X size={14} aria-hidden className="shrink-0 text-bad" />;
  return (
    <svg aria-hidden viewBox="0 0 14 14" className="size-3.5 shrink-0 text-foreground">
      <circle cx="7" cy="7" r="6" fill="none" strokeWidth="1.6" className={state === "going" ? "stroke-border" : "stroke-current"} />
      {state === "going" ? (
        <circle cx="7" cy="7" r="6" fill="none" strokeWidth="1.6" stroke="currentColor" strokeDasharray="12 40" className="origin-center motion-safe:animate-spin" />
      ) : (
        <motion.path d="M4 7.2l2 2 4-4.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.35, delay: 0.1 }} />
      )}
    </svg>
  );
}

/** This computer's earlier chats for the module, newest first, by day, with a search over what each asked. */
function PastChats({
  workspaceId,
  moduleId,
  chats,
  going,
  onOpen,
  onBack,
  onNew,
  onDeleted,
}: {
  workspaceId: string;
  moduleId: string;
  chats: ChatListed[] | undefined;
  /** The run that goes on, whose chat can't be deleted yet. */
  going: string | undefined;
  onOpen: (id: string) => void;
  onBack: () => void;
  /** Starts an empty chat. Left out while one can't start, such as in a teammate's window. */
  onNew?: () => void;
  onDeleted: () => void;
}) {
  const [query, setQuery] = useState("");
  const all = chats ?? [];
  const words = query.trim().toLowerCase();
  const found = words ? all.filter((chat) => askedText(chat.hint, chat.find).toLowerCase().includes(words)) : all;
  const days = byDay(found, (chat) => chat.startedAt);
  const clearable = all.filter((chat) => chat.id !== going);
  return (
    <>
      <div className="flex h-11 shrink-0 items-center gap-1 pr-3 pl-1.5">
        <Button variant="link" size="sm" className="px-1.5" onClick={onBack}>
          <ChevronLeft size={14} />
          {t("chat.title")}
        </Button>
        <h3 className="text-(length:--fs-name) font-medium">
          {t("chat.past.history")}
          {chats && <span className="font-normal text-muted-foreground"> · {all.length}</span>}
        </h3>
      </div>
      {all.length > 0 && (
        <SearchField label={t("chat.past.search")} value={query} onChange={setQuery} className="shrink-0 px-3 pb-3" />
      )}
      <ScrollArea className="min-h-0 flex-auto border-t" fade>
        {chats?.length === 0 && <p className="px-3 py-3 text-(length:--fs-name) text-muted-foreground">{t("chat.past.none")}</p>}
        {words && found.length === 0 && <p className="px-3 py-3 text-(length:--fs-name) text-muted-foreground">{t("chat.past.noMatch", { words: query.trim() })}</p>}
        <section aria-label={t("chat.past.title")}>
        {days.map(({ day, items: those }) => (
          <div key={day} className="pt-1.5 pb-1">
            <div className="flex h-7 items-center justify-between px-3 text-xs text-muted-foreground">
              <span className="font-medium">{day}</span>
              <span className="tabular-nums">{totalUsdText(costOfChats(those))}</span>
            </div>
            <ul aria-label={day} className="flex flex-col gap-0.5 px-1.5">
              {those.map((chat) => (
                <li key={chat.id} className="relative">
                  <Button variant="quiet" size="sm" className="h-auto w-full flex-col items-start gap-0.5 py-2 pr-24 pl-1.5 font-normal" onClick={() => onOpen(chat.id)}>
                    <span className="w-full truncate text-left text-foreground">{askedText(chat.hint, chat.find)}</span>
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      {timeText(chat.startedAt)}
                      <span aria-hidden>·</span>
                      <ChatDot chat={chat} going={chat.id === going} />
                    </span>
                  </Button>
                  {/* The cost and the trash sit on the row, so pointing anywhere on it lights the whole row. */}
                  <div className="pointer-events-none absolute inset-y-0 right-1 flex items-center gap-1">
                    {chat.ended && <span className="text-xs text-muted-foreground tabular-nums">{totalUsdText(chat.ended)}</span>}
                    <DeleteChat workspaceId={workspaceId} moduleId={moduleId} chat={chat} disabled={chat.id === going} className="pointer-events-auto" onDeleted={onDeleted} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
        </section>
      </ScrollArea>
      {(onNew || all.length > 0) && (
        <div className={cn("flex shrink-0 flex-col gap-1 border-t px-3 pt-3", /* The row under the button has room of its own round its words. */ all.length > 0 ? "pb-2" : "pb-3")}>
          {onNew && (
            <Button className="w-full" onClick={onNew}>
              <SquarePen />
              {t("chat.new")}
            </Button>
          )}
          {all.length > 0 && (
            <div className="flex h-9 items-center">
              <DeleteButton
                label={t("chat.past.clear.name")}
                words
                submitLabel={t("chat.past.clear.submit")}
                disabled={clearable.length === 0}
                className="-ml-2"
                title={t("chat.past.clear.title")}
                description={t("chat.past.clear.count", { count: clearable.length })}
                onDelete={() => deleteChats(clearable.map((chat) => chat.id), (id) => api.delete(moduleApi(workspaceId, moduleId, `ai/chats/${id}`)), onDeleted)}
                done={t("chat.past.clear.done")}
                onDone={onDeleted}
              >
                {t(going ? "chat.past.clear.aboutWorking" : "chat.past.clear.about")}
                {clearable.some((chat) => chat.rewinds) && <span className="mt-1 block">{t("chat.past.clear.rewinds")}</span>}
              </DeleteButton>
              <span className="ml-auto pr-0.5 text-xs text-muted-foreground tabular-nums">
                {t("chat.past.count", { count: all.length })} · {totalUsdText(costOfChats(all))}
              </span>
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** How a past chat ended, as a small dot and a word: done, working still, or stopped. */
function ChatDot({ chat, going }: { chat: ChatListed; going: boolean }) {
  if (going) return <StatusDot state="busy">{t("chat.status.working")}</StatusDot>;
  if (!chat.ended) return <StatusDot state="empty">{t("chat.past.didntEnd")}</StatusDot>;
  return <StatusDot state={chat.ended.end === "done" ? "ok" : chat.ended.end === "stopped" ? "empty" : "bad"}>{endText(chat.ended.end)}</StatusDot>;
}

/** What chats cost together: each chat's turns, added up. */
const costOfChats = (chats: readonly ChatListed[]) => addSums(chats.flatMap((chat) => (chat.ended ? [chat.ended] : [])));

/**
 * One past chat, read-only. Its tool uses still show their parts. **Replay** walks the camera
 * through what Kinora looked at, one look every 1.5 s, and stops at the end or when you press Stop.
 * **Continue** makes it the chat here again, so your next message goes on in it.
 */
function PastChat({
  workspaceId,
  moduleId,
  id,
  going,
  view,
  onMark,
  see,
  clears,
  proposals,
  motion,
  onContinue,
  busy,
  opening,
  onBack,
  onDeleted,
}: {
  workspaceId: string;
  moduleId: string;
  id: string;
  /** Whether this chat's run goes on, so it can't be deleted yet. */
  going: boolean;
  view: RefObject<PreviewHandle | null>;
  onMark: (paths: readonly string[]) => void;
  /** Whether a tool row shows through the parts in front of what it looked at. */
  see: boolean;
  /** Counts the clicks beside the machine, which leave no row chosen. */
  clears: number;
  proposals: ProposalListed[] | undefined;
  /** What moves on the timeline now, for the parts of a belt or a group the chat points at. */
  motion: MotionFile | null | undefined;
  /** Goes on in this chat: it becomes the chat here. Left out for a window that doesn't build. */
  onContinue?: () => void;
  /** Whether Kinora works in another chat now, so this one can't go on yet. */
  busy: boolean;
  /** Whether this chat is on its way to becoming the chat here. */
  opening: boolean;
  onBack: () => void;
  onDeleted: () => void;
}) {
  const found = usePastChat(workspaceId, moduleId, id);
  const chat = useMemo(() => (found ? chatOf(found.events, { message: found.head.hint, find: found.head.find }) : undefined), [found]);
  const spent = useMemo(() => found && spentOn(found.events), [found]);
  const looks = useMemo(() => chat?.items.filter((item): item is Tool => item.kind === "tool" && (item.paths.length > 0 || item.box !== undefined)) ?? [], [chat]);
  const { focus, shown, showTool, showParts } = useShowing(view, onMark, see, clears);
  /** The things this past chat pointed at: its numbers show in its words, and a click shows the part. */
  const refs = useMemo(() => (chat ? chatRefsOf(chat) : []), [chat]);
  const [replaying, setReplaying] = useState<number | null>(null);
  useEffect(() => {
    if (replaying === null) return;
    const tool = looks[replaying];
    if (!tool) return;
    showTool(tool, true);
    document.querySelector(`[data-chat-key="${tool.key}"]`)?.scrollIntoView({ block: "nearest" });
    const timer = setTimeout(() => setReplaying(replaying + 1 < looks.length ? replaying + 1 : null), FOLLOW_EVERY_MS);
    return () => clearTimeout(timer);
  }, [replaying]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <RefsProvider value={{ refs, onGo: (ref) => showParts({ key: `ref:${ref.n}`, paths: [...pathsOf(ref, motion)] }) }}>
      <div className="flex h-11 shrink-0 items-center gap-2 pr-2.5 pl-1.5">
        <Button variant="link" size="sm" className="px-1.5" onClick={onBack}>
          <ChevronLeft size={14} />
          {t("chat.past.title")}
        </Button>
        {looks.length > 0 && (
          <Button variant="raised" size="sm" className="ml-auto" onClick={() => setReplaying(replaying === null ? 0 : null)}>
            {replaying === null ? <Play /> : <Square />}
            {t(replaying === null ? "chat.past.replay" : "chat.past.stopReplay")}
          </Button>
        )}
        {found && onContinue && (
          // A button that can't be pressed says nothing to the pointer, so the box round it says why.
          <span data-says={busy ? t("chat.past.busyElsewhere") : undefined} className={cn("flex", looks.length === 0 && "ml-auto")}>
            <Button size="sm" disabled={busy || opening} onClick={onContinue}>
              {t("chat.past.continue")}
            </Button>
          </span>
        )}
        {found && <DeleteChat workspaceId={workspaceId} moduleId={moduleId} chat={found.head} disabled={going} className={cn("-mr-1.5", looks.length === 0 && !onContinue && "ml-auto")} onDeleted={onDeleted} />}
      </div>
      <ChatScroll>
        {found === undefined && <p className="px-1.5 py-1.5 text-(length:--fs-name) text-muted-foreground">{t("chat.reading")}</p>}
        {found === null && <p className="px-1.5 py-1.5 text-(length:--fs-name) text-muted-foreground">{t("chat.past.cantRead")}</p>}
        {found && chat && (
          <>
            <p className="px-1.5 pt-1 text-xs text-muted-foreground">
              {dayAndTime(found.head.startedAt)}
            </p>
            <ChatSteps
              items={chat.items}
              startedAt={Date.parse(found.head.startedAt)}
              live={false}
              onAnswer={async () => undefined}
              onPermit={async () => undefined}
              focus={focus}
              onTool={showTool}
              proposals={proposals}
              shown={shown}
              onShow={showParts}
            />
          </>
        )}
      </ChatScroll>
      {chat?.end && spent && (
        <div className="flex h-11 shrink-0 items-center border-t px-3 text-(length:--fs-name) text-muted-foreground">
          {endText(chat.end.end)} · {secondsText(spent.seconds)} · {totalUsdText(spent)}
        </div>
      )}
    </RefsProvider>
  );
}

/** Deletes one chat on this computer, after asking. The proposal it handed in stays. */
function DeleteChat({ workspaceId, moduleId, chat, disabled, className, onDeleted }: { workspaceId: string; moduleId: string; chat: ChatListed; disabled: boolean; className?: string; onDeleted: () => void }) {
  const title = askedText(chat.hint, chat.find);
  return (
    <DeleteButton
      label={t("chat.past.delete.name", { chat: title })}
      submitLabel={t("chat.past.delete.submit")}
      disabled={disabled}
      className={className}
      title={t("chat.past.delete.title")}
      description={`${dayAndTime(chat.startedAt)} · ${title}`}
      onDelete={() => api.delete(moduleApi(workspaceId, moduleId, `ai/chats/${chat.id}`))}
      done={t("chat.past.delete.done")}
      onDone={onDeleted}
    >
      {t("chat.past.delete.about", { chat: title })}
      {chat.rewinds && <span className="mt-1 block">{t("chat.past.delete.rewinds")}</span>}
    </DeleteButton>
  );
}

/**
 * What shows in 3D from the chat: the tool row whose parts or space you clicked, or the proposal
 * row whose parts you clicked. Each marks its parts and frames them. With `see`, they show through
 * the parts in front of them.
 */
function useShowing(view: RefObject<PreviewHandle | null>, onMark: (paths: readonly string[]) => void, see: boolean, clears: number) {
  const [focus, setFocus] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  // A click beside the machine leaves no row chosen. The stage clears the marks itself.
  const [clearsSeen, setClearsSeen] = useState(clears);
  if (clearsSeen !== clears) {
    setClearsSeen(clears);
    setFocus(null);
    setShown(null);
  }
  return {
    focus,
    shown,
    /** Shows what `tool` looked at: `gentle` when Replay moves the camera, not your click. */
    showTool: (tool: Tool, gentle = false) => {
      setFocus(tool.key);
      setShown(null);
      onMark(tool.paths);
      showLook(view.current, tool, { see, gentle });
    },
    showParts: (show: Shown) => {
      setShown(show.key);
      setFocus(null);
      onMark(show.paths);
      view.current?.fitParts(show.paths);
      view.current?.seeThrough(see ? { paths: show.paths } : null);
    },
  };
}

/** The time and cost of every turn of a chat, added up. */
function spentOn(events: readonly RunEvent[]) {
  const ends = events.flatMap((event) => (event.type === "end" ? [event] : []));
  return { seconds: ends.reduce((sum, end) => sum + end.seconds, 0), ...sumPrices(ends) };
}

const DAY_AND_TIME = { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" } as const;

/** A date and time as its reader writes them, such as "12 Dec, 14:05". */
const dayAndTime = (iso: string) => dateText(iso, DAY_AND_TIME);

/** The chat's rows before what you sent in turn `turn`: what a chat rewound to that turn keeps. */
function before(items: ChatItem[], turn: number): ChatItem[] {
  const cut = items.findIndex((item) => item.kind === "you" && item.turn === turn);
  return cut === -1 ? items : items.slice(0, cut);
}
