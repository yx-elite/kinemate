"use client";

import type { ChatListed, ProposalListed } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { cn } from "cn";
import { ChevronLeft, Crosshair, History, Play, Sparkle, Square, SquarePen, X } from "lucide-react";
import { motion } from "motion/react";
import { type RefObject, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { z } from "zod";
import { useBuilder } from "@/components/builder-state";
import { DeleteButton } from "@/components/delete-button";
import { XIcon } from "@/components/icons/x";
import { CARD_TITLE, CARD_TITLE_ROW } from "@/components/model/stage-card";
import { menuOpen, typing } from "@/components/model/stage-tools";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useKept } from "@/hooks/use-kept";
import { useKeptWidth } from "@/hooks/use-kept-width";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { END_WORDS, secondsText, tokensText, usdText } from "@/lib/run-text";
import { type ChatItem, type ChatState, chatOf, newestLook, waitingOn } from "./chat-items";
import { ChatSteps, Thinking, WorkingMark, YouSaid } from "./chat-steps";
import { useAgentChoice } from "./agent-choice";
import { barMoves, DockNews, PromptBar } from "./prompt-bar";
import { repeatedAsk, sameWords, skillName } from "./skill-words";
import { SkillNote, type SkillNoteState, useSkills } from "./skills";
import { ProposalView, type Shown } from "./proposal-view";
import { FOLLOW_EVERY_MS, showLook, useFollow } from "./use-follow";
import { useChats, usePastChat, useProposals, useRun } from "./use-run";
import { AGENT, ENGINE } from "@/lib/agent";

/** The chat card on a desk: how wide it may be. */
export const MOTION_WIDTH = { least: 296, start: 360, most: 560 };

/** How wide you left the chat card on this browser, and a way to change it. */
export const useMotionWidth = () => useKeptWidth("km-motion-panel", MOTION_WIDTH);

type Tool = Extract<ChatItem, { kind: "tool" }>;

type Props = {
  workspaceId: string;
  moduleId: string;
  view: RefObject<PreviewHandle | null>;
  /** Marks parts in 3D, such as one moving group, or none. */
  onMark: (paths: readonly string[]) => void;
  /** Whether the card shows its own title. Not in a drawer, which has one. */
  titled?: boolean;
  /** Whether the chat card is open. A drawer on a phone is open whenever it shows. */
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** The place at the bottom of the stage where the bar waits while the card is shut. None on a phone. */
  dock: HTMLElement | null;
  /** Tells whether you use the bar on the dock now, so the stage clears its cards away. */
  onEngage?: (engaged: boolean) => void;
};

const HINT_EXAMPLE = "Such as: the two belts run right to left on top, and the pallets come back underneath.";

type Page = { kind: "now" } | { kind: "chats" } | { kind: "chat"; id: string };

/**
 * The chat with Kinora, on every page with the 3D view. For now Kinora finds what moves.
 *
 * While the card is shut, a small bar waits on the dock at the bottom of the stage. Once you send,
 * the bar flows into the card, and the card shows Kinora's run as it goes, with its questions, then
 * what it handed in. Shut the card and the bar flows back to the dock; while Kinora works, or once
 * it ended while the card was shut, the dock says so instead, and opens the card when clicked.
 *
 * The camera follows what Kinora looks at while the card is open, unless you turn Follow off. Past
 * chats on this computer open again, read-only, and Replay walks the camera through one. Only the
 * builder asks Kinora and answers it. Everyone else sees the newest proposal.
 */
export function MotionPanel({ workspaceId, moduleId, view, onMark, titled = true, open, onOpen, onClose, dock, onEngage }: Props) {
  const { canEdit } = useBuilder();
  const run = useRun(workspaceId, moduleId);
  const { followed } = run;
  const [page, setPage] = useState<Page>({ kind: "now" });
  /** The run you put aside with **New chat**, so the bar waits for a new one. */
  const [putAside, setPutAside] = useState<string>();
  /** What you sent, while Kinemate starts Kinora and before its run shows. */
  const [sent, setSent] = useState<{ hint: string; id?: string }>();
  const [draft, setDraft] = useState("");
  const [startError, setStartError] = useState<string>();
  const [choice, changeChoice] = useAgentChoice();
  const { skills, save: saveSkill } = useSkills();
  const [followKept, keepFollow] = useKept("km-motion-follow");
  const follow = followKept !== "off";
  const { focus, shown, showTool, showParts } = useShowing(view, onMark);

  const chat = useMemo(() => (followed ? chatOf(followed.events) : undefined), [followed]);
  const ended = chat?.end !== undefined;
  const handedIn = chat?.items.filter((item) => item.kind === "proposal").length ?? 0;
  // Read again each time a run starts, hands in or ends.
  const again = `${followed?.run.id}:${handedIn}:${ended}`;
  const proposals = useProposals(workspaceId, moduleId, again);
  /** How many chats you deleted here, so the list is read again after each. */
  const [deleted, setDeleted] = useState(0);
  const chats = useChats(workspaceId, moduleId, `${again}:${deleted}`);
  const onDeleted = () => setDeleted((count) => count + 1);
  const current = followed && followed.run.id !== putAside ? followed : null;
  const going = current !== null && !ended;
  // Once the run you started shows, it tells its own story.
  if (sent?.id !== undefined && followed?.run.id === sent.id) setSent(undefined);
  const starting = current ? undefined : sent;
  /** The run you saw going here, and whether you saw how it ended: the dock has news until you do. */
  const [watched, setWatched] = useState<{ id: string; seen: boolean }>();
  if (going && watched?.id !== current.run.id) setWatched({ id: current.run.id, seen: false });
  if (open && ended && watched?.id === current?.run.id && watched && !watched.seen) setWatched({ ...watched, seen: true });
  const fresh = ended && current !== null && watched?.id === current.run.id && !watched.seen;

  const look = going && open && page.kind === "now" ? newestLook(chat?.items ?? []) : undefined;
  useFollow(view, look, follow);
  // What Kinora looks at is marked as it goes, when the camera follows.
  useEffect(() => {
    if (look && follow) onMark(look.paths);
  }, [look?.key, follow]); // eslint-disable-line react-hooks/exhaustive-deps

  const openChat = () => {
    barMoves();
    onOpen();
  };
  const closeChat = () => {
    barMoves();
    onClose();
  };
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

  const send = () => {
    const hint = draft.trim();
    const aside = putAside;
    setStartError(undefined);
    setSent({ hint });
    setPutAside(current?.run.id ?? putAside);
    setPage({ kind: "now" });
    setDraft("");
    if (!open) openChat();
    run.start(hint, choice).then(
      ({ id }) => setSent((now) => now && { ...now, id }),
      (failed: unknown) => {
        setSent(undefined);
        setPutAside(aside);
        setDraft(hint);
        setStartError(failed instanceof Error ? failed.message : `Kinemate couldn't start ${AGENT}.`);
      },
    );
  };
  const newChat = () => {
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
          () => setKeeping(undefined),
        );
      }}
    />
  );
  const bar = (where: "card" | "dock") => (
    <PromptBar
      text={draft}
      onText={setDraft}
      busy={going}
      where={where}
      placeholder={going ? `${AGENT} is working…` : skills?.length ? `Ask ${AGENT}, or type / for your skills` : where === "dock" ? `Ask ${AGENT} to find what moves` : ended && current ? "Find what moves again, with a new hint" : HINT_EXAMPLE}
      error={startError}
      onSend={send}
      onStop={run.stop}
      choice={choice}
      onChoice={changeChoice}
      skills={skills ?? []}
      note={note}
      onWide={where === "dock" ? onEngage : undefined}
      onOpen={where === "dock" ? openChat : undefined}
    />
  );
  const asking = followed !== undefined && canEdit;

  return (
    <div className="flex min-h-0 flex-auto flex-col">
      {titled && (
        <div className={CARD_TITLE_ROW}>
          <h2 className={CARD_TITLE}>Chat</h2>
          {(going || starting) && <WorkingMark />}
          <div className="ml-auto flex items-center gap-0.5">
            <Button variant="quiet" size="icon-sm" aria-label={`Follow what ${AGENT} looks at`} title={`Follow what ${AGENT} looks at`} aria-pressed={follow} onClick={() => keepFollow(follow ? "off" : "on")}>
              <Crosshair size={16} />
            </Button>
            <Button variant="quiet" size="icon-sm" aria-label="Past chats" title="Past chats on this computer" aria-pressed={page.kind !== "now"} onClick={() => setPage(page.kind === "now" ? { kind: "chats" } : { kind: "now" })}>
              <History size={16} />
            </Button>
            {canEdit && current && ended && (
              <Button variant="quiet" size="icon-sm" aria-label="New chat" title="New chat" onClick={newChat}>
                <SquarePen size={16} />
              </Button>
            )}
            <Button variant="quiet" size="icon-sm" aria-label="Close the chat" onClick={closeChat}>
              <XIcon size={16} />
            </Button>
          </div>
        </div>
      )}
      {page.kind === "chats" && (
        <PastChats workspaceId={workspaceId} moduleId={moduleId} chats={chats} going={going ? current.run.id : undefined} onOpen={(id) => setPage({ kind: "chat", id })} onBack={() => setPage({ kind: "now" })} onDeleted={onDeleted} />
      )}
      {page.kind === "chat" && (
        <PastChat
          workspaceId={workspaceId}
          moduleId={moduleId}
          id={page.id}
          going={going && current.run.id === page.id}
          view={view}
          onMark={onMark}
          proposals={proposals}
          onBack={() => setPage({ kind: "chats" })}
          onDeleted={() => {
            onDeleted();
            setPage({ kind: "chats" });
          }}
        />
      )}
      {page.kind === "now" && (
        <>
          <ScrollArea className="min-h-0 flex-auto border-t" viewportClassName="flex flex-col">
            <div className="flex flex-col gap-2 p-2">
              {followed === undefined && <p className="px-1.5 py-1.5 text-[13px] text-muted-foreground">Reading…</p>}
              {(current || starting) && <YouSaid text={current ? current.run.hint : (starting?.hint ?? "")} />}
              {current && chat && (
                <ChatSteps
                  items={chat.items}
                  live={canEdit && going}
                  onAnswer={run.answer}
                  onPermit={run.permit}
                  focus={focus}
                  onTool={showTool}
                  proposals={proposals}
                  shown={shown}
                  onShow={showParts}
                  waiting={going && !waitingOn(chat) && !isRunning(chat.items.at(-1)) ? "Thinking" : undefined}
                />
              )}
              {!current && starting && <Thinking words={`Starting ${AGENT}`} />}
              {followed !== undefined && !current && !starting && (canEdit ? <Welcome /> : <OnlyBuilder />)}
              {followed !== undefined && !current && !starting && <Newest proposal={proposals?.[0]} shown={shown} onShow={showParts} />}
            </div>
          </ScrollArea>
          {asking && open && <div className="shrink-0 px-2 pb-2">{bar("card")}</div>}
          {current && chat && <RunStatus chat={chat} going={going} startedAt={current.run.startedAt} />}
        </>
      )}
      {dock && !open && followed !== undefined && createPortal(docked(), dock)}
    </div>
  );

  /** What waits at the bottom of the stage while the card is shut. */
  function docked() {
    if (going) return <DockNews mark={<WorkingMark />} words={`${AGENT} is working`} meta={<Ticking from={current.run.startedAt} />} onOpen={openChat} />;
    if (fresh && chat?.end) {
      const bad = chat.end.end !== "done";
      const words = bad ? END_WORDS[chat.end.end] : handedIn > 0 ? `${AGENT} found what moves` : `${AGENT} is done`;
      return <DockNews mark={<RunMark state={bad ? "bad" : "done"} />} words={words} meta={secondsText(chat.end.seconds)} onOpen={openChat} />;
    }
    if (asking) return bar("dock");
    if (proposals?.[0]) return <DockNews mark={<Sparkle aria-hidden size={14} className="shrink-0 text-muted-foreground" />} words={`See what ${AGENT} found`} onOpen={openChat} />;
    return null;
  }
}

/** A list of words kept on this browser as JSON, or none when it is missing or broken. */
function keptList(kept: string | undefined | null): string[] {
  try {
    return z.array(z.string()).catch([]).parse(JSON.parse(kept ?? "[]"));
  } catch {
    return [];
  }
}

const isRunning = (item: ChatItem | undefined) => item?.kind === "tool" && item.state === "running";

function OnlyBuilder() {
  return <p className="px-1.5 py-1.5 text-[13px] leading-relaxed text-muted-foreground">Only the builder can ask {AGENT} to find what moves. You see what it found.</p>;
}

/** What the card says before a chat starts: what Kinora does, and what it runs on. */
function Welcome() {
  return (
    <section aria-label={`Ask ${AGENT} to find what moves`} className="flex flex-col gap-1.5 px-1.5 pt-3 pb-2">
      <h3 className="font-heading text-[15px] font-medium tracking-tight">What moves on this machine?</h3>
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        {AGENT} looks through the parts for belts, slides and turns, and where pallets stop. It asks you when it isn&apos;t sure, and the camera follows what it looks at.
      </p>
      <p className="text-xs text-muted-foreground">Runs on {ENGINE}</p>
    </section>
  );
}

/** The newest proposal, read-only, before a chat starts. */
function Newest({ proposal, shown, onShow }: { proposal: ProposalListed | undefined; shown: string | null; onShow: (show: Shown) => void }) {
  if (!proposal) return null;
  return (
    <section aria-label="Newest proposal" className="-mx-2 -mb-2">
      <p className="px-3 pt-1 pb-1 text-xs text-muted-foreground">
        Found {dateText(proposal.madeAt)} by {proposal.madeBy.name} · {usdText(proposal.run)}
      </p>
      <ProposalView proposal={proposal} shown={shown} onShow={onShow} />
    </section>
  );
}

/** Seconds since `from`, counting up. */
function Ticking({ from }: { from: string }) {
  const now = useNow();
  return <>{secondsText(Math.max(0, (now - Date.parse(from)) / 1000))}</>;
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

/** The line under the chat: while the run goes on, how long and what it cost so far; once it ends, how it ended. */
function RunStatus({ chat, going, startedAt }: { chat: ChatState; going: boolean; startedAt: string }) {
  const { cost, end } = chat;
  const spent = cost && `${usdText(cost)} · ${tokensText(cost)}`;
  const bad = end !== undefined && end.end !== "done";
  return (
    <div role="status" className="flex min-h-9 shrink-0 items-center gap-2 px-3.5 py-1.5 text-xs text-muted-foreground tabular-nums">
      <RunMark state={going ? "going" : bad ? "bad" : "done"} />
      <div className="min-w-0 flex-1">
        {going && (
          <p className="truncate">
            Working · <Ticking from={startedAt} />
          </p>
        )}
        {end && (
          <>
            <p className={cn("truncate", bad ? "text-bad" : "text-foreground")}>
              {END_WORDS[end.end]} · {secondsText(end.seconds)}
            </p>
            {end.message && <p>{end.message}</p>}
          </>
        )}
      </div>
      {spent && <span className="shrink-0 truncate">{spent}</span>}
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

/** This computer's earlier runs for the module, newest first. */
function PastChats({
  workspaceId,
  moduleId,
  chats,
  going,
  onOpen,
  onBack,
  onDeleted,
}: {
  workspaceId: string;
  moduleId: string;
  chats: ChatListed[] | undefined;
  /** The run that goes on, whose chat can't be deleted yet. */
  going: string | undefined;
  onOpen: (id: string) => void;
  onBack: () => void;
  onDeleted: () => void;
}) {
  return (
    <ScrollArea className="min-h-0 flex-auto border-t">
      <div className="px-1.5 pt-1.5">
        <Button variant="link" size="sm" className="px-1.5" onClick={onBack}>
          <ChevronLeft size={14} />
          Chat
        </Button>
      </div>
      {chats?.length === 0 && <p className="px-3 py-2 text-[13px] text-muted-foreground">No chats on this computer yet.</p>}
      <ul aria-label="Past chats" className="flex flex-col px-1.5 pb-1.5">
        {chats?.map((chat) => (
          <li key={chat.id} className="flex min-h-12 items-stretch gap-0.5">
            <Button variant="quiet" size="sm" className="h-auto min-w-0 flex-1 flex-col items-start justify-center gap-0.5 py-1.5 pl-1.5 font-normal" onClick={() => onOpen(chat.id)}>
              <span className="flex w-full items-center gap-2">
                <span className="truncate text-foreground">{chat.hint || "No hint"}</span>
                {chat.ended && <span className="ml-auto shrink-0 text-muted-foreground tabular-nums">{usdText(chat.ended)}</span>}
              </span>
              <span className="text-xs text-muted-foreground">
                {dateText(chat.startedAt)}
                {chat.ended ? ` · ${END_WORDS[chat.ended.end]}` : " · Didn't end"}
              </span>
            </Button>
            <DeleteChat workspaceId={workspaceId} moduleId={moduleId} chat={chat} disabled={chat.id === going} className="self-center" onDeleted={onDeleted} />
          </li>
        ))}
      </ul>
    </ScrollArea>
  );
}

/**
 * One past chat, read-only. Its tool uses still show their parts. **Replay** walks the camera
 * through what Kinora looked at, one look every 1.5 s, and stops at the end or when you press Stop.
 */
function PastChat({
  workspaceId,
  moduleId,
  id,
  going,
  view,
  onMark,
  proposals,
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
  proposals: ProposalListed[] | undefined;
  onBack: () => void;
  onDeleted: () => void;
}) {
  const found = usePastChat(workspaceId, moduleId, id);
  const chat = useMemo(() => (found ? chatOf(found.events) : undefined), [found]);
  const looks = useMemo(() => chat?.items.filter((item): item is Tool => item.kind === "tool" && (item.paths.length > 0 || item.box !== undefined)) ?? [], [chat]);
  const { focus, shown, showTool, showParts } = useShowing(view, onMark);
  const [replaying, setReplaying] = useState<number | null>(null);
  useEffect(() => {
    if (replaying === null) return;
    const tool = looks[replaying];
    if (!tool) return;
    showTool(tool);
    document.querySelector(`[data-chat-key="${tool.key}"]`)?.scrollIntoView({ block: "nearest" });
    const timer = setTimeout(() => setReplaying(replaying + 1 < looks.length ? replaying + 1 : null), FOLLOW_EVERY_MS);
    return () => clearTimeout(timer);
  }, [replaying]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div className="flex h-11 shrink-0 items-center gap-2 border-t pr-2.5 pl-1.5">
        <Button variant="link" size="sm" className="px-1.5" onClick={onBack}>
          <ChevronLeft size={14} />
          Past chats
        </Button>
        {looks.length > 0 && (
          <Button variant="raised" size="sm" className="ml-auto" onClick={() => setReplaying(replaying === null ? 0 : null)}>
            {replaying === null ? <Play size={12} /> : <Square size={12} />}
            {replaying === null ? "Replay" : "Stop"}
          </Button>
        )}
        {found && <DeleteChat workspaceId={workspaceId} moduleId={moduleId} chat={found.head} disabled={going} className={cn("-mr-1.5", looks.length === 0 && "ml-auto")} onDeleted={onDeleted} />}
      </div>
      <ScrollArea className="min-h-0 flex-auto border-t">
        {found === undefined && <p className="px-3 py-3 text-[13px] text-muted-foreground">Reading…</p>}
        {found === null && <p className="px-3 py-3 text-[13px] text-muted-foreground">Kinemate couldn&apos;t read this chat.</p>}
        {found && chat && (
          <>
            <p className="px-3 pt-3 text-xs text-muted-foreground">
              {dateText(found.head.startedAt)} · {found.head.hint ? `"${found.head.hint}"` : "No hint"}
            </p>
            <ChatSteps
              items={chat.items}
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
      </ScrollArea>
      {chat?.end && (
        <div className="flex h-11 shrink-0 items-center border-t px-3 text-[13px] text-muted-foreground">
          {END_WORDS[chat.end.end]} · {secondsText(chat.end.seconds)} · {usdText(chat.end)}
        </div>
      )}
    </>
  );
}

/** Deletes one chat on this computer, after asking. The proposal it handed in stays. */
function DeleteChat({ workspaceId, moduleId, chat, disabled, className, onDeleted }: { workspaceId: string; moduleId: string; chat: ChatListed; disabled: boolean; className?: string; onDeleted: () => void }) {
  const name = chat.hint ? `"${chat.hint}"` : "this chat";
  return (
    <DeleteButton
      label={`Delete chat: ${chat.hint || dateText(chat.startedAt)}`}
      submitLabel="Delete chat"
      disabled={disabled}
      className={className}
      title="Delete this chat?"
      description={`${dateText(chat.startedAt)} · ${chat.hint || "No hint"}`}
      onDelete={() => api.delete(moduleApi(workspaceId, moduleId, `ai/chats/${chat.id}`))}
      done="Chat deleted"
      onDone={onDeleted}
    >
      Kinemate deletes {name} from this computer, with every step {AGENT} took. What it handed in stays with the module, for everyone.
    </DeleteButton>
  );
}

/**
 * What shows in 3D from the chat: the tool row whose parts or space you clicked, or the proposal
 * row whose parts you clicked. Each marks its parts and frames them.
 */
function useShowing(view: RefObject<PreviewHandle | null>, onMark: (paths: readonly string[]) => void) {
  const [focus, setFocus] = useState<string | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  return {
    focus,
    shown,
    showTool: (tool: Tool) => {
      setFocus(tool.key);
      setShown(null);
      onMark(tool.paths);
      showLook(view.current, tool);
    },
    showParts: (show: Shown) => {
      setShown(show.key);
      setFocus(null);
      onMark(show.paths);
      view.current?.fitParts(show.paths);
    },
  };
}

/** A date and time as this computer writes them, such as "12 Dec, 14:05". */
const dateText = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
