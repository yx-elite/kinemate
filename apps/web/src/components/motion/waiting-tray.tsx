"use client";

import type { WaitingNow } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { ArrowUp, Clock, Pencil, X } from "lucide-react";
import { AnimatePresence, motion, Reorder, useDragControls, useIsPresent } from "motion/react";
import { type KeyboardEvent, type PointerEvent, type ReactElement, type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { GLIDES_HOME, movedIn, ReorderGrip } from "@/components/reorder-grip";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useVoice } from "@/components/voice/use-voice";
import { MicButton, SpokenField, voiceProblem, VoiceStrip, withHeard } from "@/components/voice/voice-parts";
import { EASE_FLUID, EASING_FLUID, lessMotion } from "@/lib/glide";
import { sayWhyNotSent } from "./answers";
import { type Asked, askedText } from "./chat-items";
import { ChosenChips } from "./chat-steps";
import type { Edits } from "./prompt-bar";
import { WithRefs } from "./ref-mark";
import type { Chosen } from "./refs";
import { useHold, type Waiting } from "./use-waiting";

const GLIDE = { duration: 0.42, ease: EASE_FLUID };
/** How far the words stand from the clock's column once each row has a grip there, in pixels: the clock and the room beside it. */
const BESIDE_GRIP = 20;

type Props = {
  line: Waiting;
  /** Kinora works. Else nothing goes by itself: the messages wait for you. */
  going: boolean;
  /** What Kinora waits on you for now, the oldest first. */
  asked: readonly Asked[];
  /** The workspace's and module's names, a hint for the speech model. */
  names: readonly string[];
  /** Keeps the new words of the message you edit, by its id, while the chat is drawn anew, such as on a phone you turn. */
  edits: Edits;
  /** Takes the words you were editing when the message goes meanwhile, as after the computer slept: Kinora read it as it was. */
  onLeftOver: (words: string) => void;
};

/**
 * What sending `message` now ends first, and the question or the change that goes for it. What the next answer doesn't take
 * along goes only once Kinora is done, whatever she waits for.
 */
export function endsFor({ goes }: Pick<WaitingNow, "goes">, { going, asked }: Pick<Props, "going" | "asked">): { ends: "nothing" | "work" | "question" | "change"; waits?: string } {
  if (!going) return { ends: "nothing" };
  const first = goes === "next-answer" ? asked[0] : undefined;
  return first && first.kind !== "permission" ? { ends: first.kind, waits: first.id } : { ends: "work" };
}

/** What the head of the line says, and its one button, which sends them all. */
export function headOf(rows: readonly WaitingNow[], { going, asked, editing }: Pick<Props, "going" | "asked"> & { editing: boolean }) {
  const count = rows.length;
  const paused = rows.filter(({ paused }) => paused).length;
  const first = rows[0]?.goes === "next-answer" ? asked[0] : undefined;
  const { ends } = endsFor(rows[0] ?? { goes: "next-turn" }, { going, asked });
  const says = () => {
    if (!going || paused === count) return t("chat.waiting.notSent");
    if (editing) return t("chat.waiting.held");
    if (paused > 0) return t("chat.waiting.someNotSent", { count: paused });
    if (rows.every(({ goes }) => goes === "next-turn")) return t("chat.waiting.after");
    if (rows.some(({ goes }) => goes === "next-turn")) return t("chat.waiting.inOrder");
    if (first) return t(first.kind === "change" ? "chat.waiting.afterDecision" : "chat.waiting.afterAnswer");
    return t("chat.waiting.next");
  };
  const button = count > 1 && (ends === "work" || ends === "nothing") ? t("chat.waiting.sendAll") : t(`chat.waiting.send.${ends}`);
  return { says: says(), button, tip: ends === "nothing" ? undefined : t(`chat.waiting.tips.${ends}`, { count }) };
}

/**
 * The messages you wrote while Kinora works: a tray that stands behind the chat's box and comes out over it. The head says when she
 * reads them, and sends them now. Each message can be changed or taken out, and with two or more put in order by its grip, or sent
 * before the others. What you edit or drag she doesn't read meanwhile.
 */
export function WaitingTray({ line, going, asked, names, edits, onLeftOver }: Props) {
  const { rows } = line;
  /** The message you edit, with its words as they were and as they are now. `again`: it opened by itself, and leaves the keys to where you type. */
  const [editing, setEditing] = useState<{ id: string; was: string; words: string; again?: true } | undefined>(() => {
    const open = rows.find(({ id }) => edits.has(id));
    return open && { id: open.id, was: open.message, words: edits.get(open.id)!, again: true };
  });
  useEffect(() => void (editing && edits.set(editing.id, editing.words)), [edits, editing]);
  const leave = () => {
    if (editing) edits.delete(editing.id);
    setEditing(undefined);
  };
  const [dragged, setDragged] = useState<string>();
  const [sending, setSending] = useState(false);
  /** Where the pointer was at the last click. Until it moves, no tooltip opens on what slid under it. */
  const [clicked, setClicked] = useState<{ x: number; y: number }>();
  useEffect(() => {
    if (!clicked) return;
    const moved = ({ clientX, clientY }: globalThis.PointerEvent) => (clientX !== clicked.x || clientY !== clicked.y) && setClicked(undefined);
    window.addEventListener("pointermove", moved);
    return () => window.removeEventListener("pointermove", moved);
  }, [clicked]);
  const quiet = clicked !== undefined || dragged !== undefined;
  // Nothing in it can be clicked or read out while it goes back behind the box.
  const present = useIsPresent();
  const edited = rows.find(({ id }) => id === editing?.id);
  const ids = rows.map(({ id }) => id);
  useHold(line, !present ? undefined : edited ? [edited.id] : dragged !== undefined ? ids : undefined);
  const gone = editing !== undefined && (!edited || !present);
  const leftOver = useEffectEvent(() => {
    if (!editing) return;
    edits.delete(editing.id);
    if (editing.words !== editing.was) onLeftOver(editing.words);
  });
  useEffect(() => {
    if (gone) leftOver();
  }, [gone]);
  const { says, button, tip } = headOf(rows, { going, asked, editing: edited !== undefined });
  const ordering = rows.length > 1 && edited === undefined;
  /** Sends `those` now. The first of them says what ends for it. */
  const send = (those: readonly WaitingNow[]) => {
    setSending(true);
    line.send(those.map(({ id }) => id), endsFor(those[0], { going, asked }).waits).catch(sayWhyNotSent).finally(() => setSending(false));
  };
  // A message that comes is the last of the line: a long one scrolls to it.
  const list = useRef<HTMLElement>(null);
  const count = useRef(rows.length);
  useLayoutEffect(() => {
    if (rows.length > count.current) list.current!.scrollTop = list.current!.scrollHeight;
    count.current = rows.length;
  }, [rows.length]);
  const layoutKey = `${ids.join()} ${editing?.id}`;
  return (
    <section
      aria-label={t("chat.waiting.name")}
      inert={!present}
      onPointerDownCapture={(event: PointerEvent) => setClicked({ x: event.clientX, y: event.clientY })}
      className={cn("wait-clip", present ? "relative mx-3 -mb-3" : "absolute inset-x-3 bottom-full -mb-3")}
    >
      <motion.div layout="position" layoutDependency={layoutKey} initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={GLIDE} className="flow-root">
        <div className="wait-tray">
          <div className="mb-1 flex h-6 items-center gap-1.5 text-xs text-muted-foreground">
            <Clock aria-hidden size={14} className="shrink-0" />
            <span aria-live="polite" className="min-w-0 flex-1 truncate">
              {says}
            </span>
            {!edited && (
              <Tip label={tip ?? button} disabled={quiet || !tip}>
                <Button variant="quiet" size="sm" disabled={sending} onClick={() => send(rows)} className="wait-item -mr-1.5 h-6 px-1.5 text-xs text-foreground">
                  {button}
                </Button>
              </Tip>
            )}
          </div>
          <ScrollArea fade className="wait-scroll" viewportRef={list} viewport={<motion.div layoutScroll />}>
            {/* Cut, as a row that glides would count as more to scroll. */}
            <Reorder.Group axis="y" as="ul" values={ids} onReorder={(next) => dragged !== undefined && line.show(next as string[])} className="flex flex-col overflow-clip px-1 pb-1.5">
              <AnimatePresence initial={false} mode="popLayout">
                {rows.map((message, at) => (
                  <Row
                    key={message.id}
                    message={message}
                    layoutKey={layoutKey}
                    lifted={dragged === message.id}
                    ordering={ordering}
                    quiet={quiet}
                    onGrab={() => setDragged(message.id)}
                    onDrop={() => {
                      setDragged(undefined);
                      void line.order(ids);
                    }}
                    onMove={(by) => {
                      const next = movedIn(ids, at, by);
                      if (next) void line.order(next);
                    }}
                    editor={
                      editing?.id === message.id && (
                        <Editor
                          words={editing.words}
                          mayBeEmpty={message.find}
                          names={names}
                          focuses={!editing.again}
                          onWords={(next) => setEditing((now) => now && { ...now, words: next(now.words) })}
                          onLeave={leave}
                          onSave={() => {
                            const words = editing.words.trim();
                            if (words !== message.message) void line.edit(message.id, words);
                            leave();
                          }}
                        />
                      )
                    }
                  >
                    {ordering && (
                      <Act label={t(`chat.waiting.thisFirst.${endsFor(message, { going, asked }).ends}`)} name={t("chat.waiting.sendThis")} quiet={quiet} disabled={sending} onClick={() => send([message])}>
                        <ArrowUp />
                      </Act>
                    )}
                    <Act label={t("chat.waiting.edit")} quiet={quiet} onClick={() => setEditing({ id: message.id, was: message.message, words: message.message })}>
                      <Pencil />
                    </Act>
                    <Act label={t("chat.waiting.remove")} quiet={quiet} onClick={() => void line.remove(message.id)}>
                      <X />
                    </Act>
                  </Row>
                ))}
              </AnimatePresence>
            </Reorder.Group>
          </ScrollArea>
        </div>
      </motion.div>
    </section>
  );
}

/** One of a row's small buttons. `name` is what it does in short, where its tooltip says more. */
const Act = ({ label, name = label, quiet, disabled, onClick, children }: { label: string; name?: string; quiet: boolean; disabled?: boolean; onClick: () => void; children: ReactElement }) => (
  <Tip label={label} disabled={quiet}>
    <Button variant="quiet" size="icon-sm" aria-label={name} disabled={disabled} onClick={onClick} className="wait-item size-6 [&_svg]:size-3.5!">
      {children}
    </Button>
  </Tip>
);

type RowProps = {
  message: WaitingNow;
  /** Changes when the line does, so the rows glide then, and never as the chat around them moves. */
  layoutKey: string;
  lifted: boolean;
  /** Its grip shows: there is another message to put it before or behind. */
  ordering: boolean;
  quiet: boolean;
  onGrab: () => void;
  onDrop: () => void;
  onMove: (by: -1 | 1) => void;
  /** What stands in its place while you edit it. */
  editor: ReactNode;
  /** Its buttons. */
  children: ReactNode;
};

/** One message that waits: its grip, at most two lines of its words, and its buttons. */
function Row({ message, layoutKey, lifted, ordering, quiet, onGrab, onDrop, onMove, editor, children }: RowProps) {
  const drag = useDragControls();
  const words = askedText(message.message, message.find);
  const chips: Chosen[] = [...(message.steps ?? []), ...(message.shots ?? []), ...(message.refs ?? [])];
  const text = useRef<HTMLDivElement>(null);
  const grips = useRef(ordering);
  // The words make room for the grip with one glide, not by a margin that grows.
  useLayoutEffect(() => {
    if (grips.current === ordering) return;
    grips.current = ordering;
    if (!lessMotion()) text.current?.animate([{ transform: `translateX(${ordering ? -BESIDE_GRIP : BESIDE_GRIP}px)` }, { transform: "none" }], { duration: GLIDE.duration * 1000, easing: EASING_FLUID });
  }, [ordering]);
  return (
    <Reorder.Item
      value={message.id}
      as="li"
      data-waiting={message.id}
      dragListener={false}
      dragControls={drag}
      layout="position"
      layoutDependency={layoutKey}
      {...GLIDES_HOME}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.15 } }}
      onDragStart={onGrab}
      onDragEnd={onDrop}
      className={cn("wait-row relative", lifted && "wait-lifted")}
    >
      {editor || (
        <div className="flex items-start px-1.5 py-[3px]">
          <span className={cn("wait-grip", ordering && "wait-grip-on")}>
            <ReorderGrip name={words} drag={drag} quiet={quiet} onMove={onMove} className="wait-item h-6" />
          </span>
          <div ref={text} className={cn("flex min-w-0 flex-1 flex-col gap-1 py-[3px] pr-1", ordering && "pl-5")}>
            {chips.length > 0 && <ChosenChips chips={chips} inBubble />}
            <p data-words="" data-says={quiet ? undefined : words} className="line-clamp-2 text-(length:--fs-name) leading-4.5 wrap-anywhere">
              <WithRefs text={words} />
            </p>
          </div>
          {/* They come once the words have come. */}
          <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.24, delay: 0.18 }} className="-mr-[5px] flex shrink-0">
            {children}
          </motion.span>
        </div>
      )}
    </Reorder.Item>
  );
}

/**
 * Changes the words of a message that waits, by hand or by voice. Enter saves them and Escape leaves them as they were. Leaving it
 * also ends a recording.
 */
function Editor({ words, mayBeEmpty, names, focuses, onWords, onLeave, onSave }: { words: string; /** It says enough with no words: it asks to detect motion. */ mayBeEmpty: boolean; names: readonly string[]; /** You opened it, so the keys go to it. */ focuses: boolean; onWords: (next: (words: string) => string) => void; onLeave: () => void; onSave: () => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const voice = useVoice({ names, onHeard: (heard) => onWords((words) => withHeard(words, heard)) });
  const can = (words.trim() !== "" || mayBeEmpty) && !voice.live && !voice.writing;
  const save = () => can && onSave();
  const focus = useEffectEvent(() => focuses && box.current?.focus({ preventScroll: true }));
  useEffect(() => void focus(), []);
  const keys = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onLeave();
    } else if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      save();
    }
  };
  return (
    <div className="flex flex-col gap-1.5 px-1.5 pt-1 pb-[3px]">
      <div className="field wait-field">
        <ScrollArea className="max-h-[120px]">
          <SpokenField ref={box} voice={voice} text={words} lines={2} aria-label={t("chat.waiting.edit")} onChange={(event) => onWords(() => event.target.value)} onKeyDown={keys} onFocus={({ currentTarget: field }) => field.setSelectionRange(field.value.length, field.value.length)} />
        </ScrollArea>
      </div>
      <div className="relative flex h-7 items-center justify-end gap-1.5">
        {voice.recording === null ? (
          <>
            <MicButton voice={voice} className="mr-auto" />
            <Button variant="raised" size="sm" onClick={onLeave}>
              {t("common.cancel")}
            </Button>
            <Button size="sm" disabled={!can} onClick={save}>
              {t("common.save")}
            </Button>
          </>
        ) : (
          <VoiceStrip voice={voice} className="inset-0" />
        )}
      </div>
      <ErrorNote>{voiceProblem(voice)}</ErrorNote>
    </div>
  );
}
