"use client";

import { FastenerList, type FastenerPart, isFastener, sameContents } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ScrollArea } from "@/components/ui/scroll-area";
import { type RefObject, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/lib/api";
import { useModuleChanges } from "@/hooks/use-module-changes";
import { CardTop } from "./bar-card";
import type { History } from "./use-history";
import { windowId } from "@/lib/window-id";
import { Segmented } from "@/components/segmented";
import { useLandsBeforeVersion } from "@/hooks/use-lands-before-version";
import { useUnsent } from "@/hooks/use-unsent";

/** No fasteners. One list, so the default never looks like a change. */
const NONE: readonly string[] = [];

/** What a part of the tree is, for its card: a fastener or not, and whether the builder said so. */
export type FastenerFacts = { fastener: boolean; marked: boolean | null; found: FastenerPart["found"] };

/** The builder's answer for the part at `path`: a fastener or not, or null for none. */
type Answer = { path: string; fastener: boolean | null };

const NOT_FOUND: FastenerFacts = { fastener: false, marked: null, found: null };

/**
 * The fasteners of the revision whose list is at `path`, read once its 3D model is `made` (and
 * again after it is made anew, or after the builder changed the module while you watch), and a way
 * for the builder to answer for a part. Until the list is read, `paths` is empty and `ready` false.
 * Each answer goes into `history`, so undo takes it back.
 */
export function useFasteners(path: string, made: string | undefined, history: History) {
  const [read, setRead] = useState<{ key: string; list: FastenerList | null }>();
  const key = `${path}?${made}`;
  // The builder's changes while you watch read the list again, as the answers may have changed.
  const changes = useModuleChanges();
  /** How many answers were sent: only a failed newest one reads the list again. */
  const sent = useRef(0);
  /** The answers on their way, sent one after another, so the file keeps the last one given, as the screen does. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  /** The answers that wait for the ones before them: a window that closes sends them all at once. */
  const waiting = useRef<(readonly Answer[])[]>([]);
  const last = useUnsent(path);
  const holdWaiting = () => (waiting.current.length > 0 ? last.holds({ window: windowId(), answers: waiting.current.flat() }) : last.clear());
  const heard = useEffectEvent((list: FastenerList | null) => {
    // Someone else answered meanwhile: no step of yours knows their answer.
    if (read?.key === key && read.list && !sameContents(list, read.list)) history.forget("fasteners");
    setRead({ key, list });
  });
  useEffect(() => {
    if (made === undefined) return;
    let current = true;
    // An answer sent meanwhile brings a newer list: this read's is older, and stays out.
    const answers = sent.current;
    const fresh = () => current && sent.current === answers;
    api.get(path, FastenerList.nullable()).then(
      (list) => fresh() && heard(list),
      // The list there is stays. With none, nothing is hidden as a fastener, and the model still shows.
      () => fresh() && setRead((now) => (now?.key === key ? now : { key, list: null })),
    );
    return () => {
      current = false;
    };
  }, [path, made, key, changes]);
  const list = read?.key === key ? read.list : undefined;
  const byPath = useMemo(() => new Map(list?.parts.flatMap((part) => part.paths.map((at) => [at, part] as const))), [list]);
  const paths = useMemo(() => list?.parts.filter(isFastener).flatMap((part) => part.paths) ?? NONE, [list]);
  const check = useMemo(() => list?.parts.filter((part) => part.found === "maybe" && part.marked === null) ?? [], [list]);
  /** Saves the answers for some parts at once, or takes back those that are null. */
  const answer = (answers: readonly Answer[]) => {
    const asked = ++sent.current;
    // Answers are saved one after another, so each saved list is newer than the one before. Another
    // revision may have come meanwhile: its list wins.
    const keep = (list: FastenerList | null) => setRead((now) => (now?.key === key ? { key, list } : now));
    waiting.current.push(answers);
    holdWaiting();
    const send = async () => {
      waiting.current = waiting.current.filter((other) => other !== answers);
      holdWaiting();
      try {
        keep(await api.post(path, FastenerList, { window: windowId(), answers }));
      } catch (failure) {
        toast.error((failure as Error).message);
        // The file may still have changed, or another window saved meanwhile: read it again.
        if (asked === sent.current) await api.get(path, FastenerList.nullable()).then(keep, () => undefined);
      }
    };
    queue.current = queue.current.then(send);
    return queue.current;
  };
  useLandsBeforeVersion(() => queue.current);
  // Undo and redo send the answer before or after, without counting as a change. An answer for
  // another revision's list stays as it is.
  useEffect(() =>
    history.follow("fasteners", (value) => {
      const step = value as { key: string; answers: Answer[] };
      if (step.key === key) void answer(step.answers);
    }),
  );
  return {
    ready: list !== undefined,
    /** The paths of every fastener. */
    paths,
    /** The parts that may be fasteners, which the builder hasn't answered for yet. */
    check,
    /** What the part at `at` is, or undefined while the list is not read, or could not be. */
    factsOf: (at: string): FastenerFacts | undefined => {
      if (!list) return undefined;
      const part = byPath.get(at);
      return part ? { fastener: isFastener(part), marked: part.marked, found: part.found } : NOT_FOUND;
    },
    /**
     * Saves the builder's answer for the parts at `at`, for every part of their names, as one step to undo. An
     * answer that only repeats what Kinemate was sure of takes the answer back instead.
     */
    mark(at: readonly string[], fastener: boolean) {
      const before = at.map((path): Answer => ({ path, fastener: (byPath.get(path) ?? NOT_FOUND).marked }));
      const after = at.map((path): Answer => {
        const { found } = byPath.get(path) ?? NOT_FOUND;
        const same = found !== "maybe" && fastener === (found === "sure");
        return { path, fastener: same ? null : fastener };
      });
      if (after.some((one, n) => one.fastener !== before[n].fastener)) history.record("fasteners", { key, answers: before }, { key, answers: after }, { alone: true });
      return answer(after);
    },
  };
}

export type Fasteners = ReturnType<typeof useFasteners>;

/** The answers to "is it a fastener", as a small two-way choice. */
const answers = () =>
  [
    { value: "yes", label: t("model.fasteners.yes") },
    { value: "no", label: t("model.fasteners.no") },
  ] as const;

/**
 * Yes and No for whether a part is a fastener, the current answer raised, or neither while nobody
 * answered (`fastener` null). The same small choice in the part's card and in Check fasteners.
 */
export function YesNo({ label, fastener, onMark, className }: { label: string; fastener: boolean | null; onMark: (fastener: boolean) => Promise<unknown>; className?: string }) {
  // Your last pick shows at once, while it is saved. Once its save is done, the saved answer shows,
  // also when the save failed.
  const [picked, setPicked] = useState<{ value: boolean }>();
  const shown = picked ? picked.value : fastener;
  const pick = (value: boolean) => {
    const mine = { value };
    setPicked(mine);
    void onMark(value).finally(() => setPicked((now) => (now === mine ? undefined : now)));
  };
  return <Segmented label={label} size="sm" value={shown === null ? "" : shown ? "yes" : "no"} onChange={(value) => pick(value === "yes")} choices={answers()} className={className} />;
}

/**
 * The parts that may be fasteners, in a card beside the whole `note`, the foot of the parts card,
 * so it opens over the stage: its title and count, one sentence on what an answer does, then one
 * row per part. A row's name selects the part, to see it in 3D, and Yes or No answers for all its
 * copies, which takes it off the list.
 */
export function CheckList({
  parts,
  note,
  onMark,
  onSelect,
  className,
}: {
  parts: FastenerPart[];
  note: RefObject<HTMLDivElement | null>;
  onMark: (paths: readonly string[], fastener: boolean) => Promise<unknown>;
  onSelect: (path: string) => void;
  /** Sizes the button that opens the card. */
  className?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="raised" size="sm" className={className} />}>
        {t("model.fasteners.check")}
      </PopoverTrigger>
      <PopoverContent aria-label={t("model.fasteners.title")} anchor={note} side="right" align="end" sideOffset={8} collisionPadding={12} className="flex w-86 max-w-[calc(100vw-1.5rem)] flex-col p-0">
        <CardTop title={t("model.fasteners.title")} tag={<Tag>{parts.length}</Tag>} />
        <p className="-mt-1 px-3 pb-2 text-(length:--fs-row) leading-4.5 text-muted-foreground">{t("model.fasteners.about")}</p>
        <ScrollArea className="max-h-72">
          <ul aria-label={t("model.fasteners.list")} className="flex flex-col px-1.5 pb-1.5">
            {parts.map((part) => {
              const [first] = part.paths;
              return (
                <li key={part.name} className="flex h-9 items-center gap-2 pr-0.5">
                  <Button variant="quiet" size="sm" data-says={part.name} className="min-w-0 flex-1 justify-start gap-2 pl-1.5" onClick={() => onSelect(first)}>
                    <span className="truncate text-foreground">{part.name}</span>
                    <span className="shrink-0 font-normal text-muted-foreground">{t("model.fasteners.copies", { count: part.paths.length })}</span>
                  </Button>
                  <YesNo label={t("model.fasteners.ask", { part: part.name })} fastener={null} onMark={(fastener) => onMark([first], fastener)} />
                </li>
              );
            })}
          </ul>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
