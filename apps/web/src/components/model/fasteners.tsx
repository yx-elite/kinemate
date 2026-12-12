"use client";

import { FastenerList, type FastenerPart } from "@kinemate/schema";
import { cn } from "cn";
import { ScrollArea } from "@/components/ui/scroll-area";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/lib/api";
import { windowId } from "@/lib/window-id";
import { CardTop } from "./bar-card";

/** No fasteners. One list, so the default never looks like a change. */
const NONE: readonly string[] = [];

/** Whether a part counts as a fastener: the builder's answer, or else what Kinemate was sure of. */
const isFastener = (part: FastenerPart) => part.marked ?? part.found === "sure";

/** What a part of the tree is, for its card: a fastener or not, and whether the builder said so. */
export type FastenerFacts = { fastener: boolean; marked: boolean | null; found: FastenerPart["found"] };

const NOT_FOUND: FastenerFacts = { fastener: false, marked: null, found: null };

/**
 * The fasteners of the revision whose list is at `path`, read once its 3D model is `made` (and
 * again after it is made anew), and a way for the builder to answer for a part. Until the list is
 * read, `paths` is empty and `ready` false.
 */
export function useFasteners(path: string, made: string | undefined) {
  const [read, setRead] = useState<{ key: string; list: FastenerList | null }>();
  const key = `${path}?${made}`;
  /** How many answers were sent: only a failed newest one reads the list again. */
  const sent = useRef(0);
  /** The answers on their way, sent one after another, so the file keeps the last one given, as the screen does. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (made === undefined) return;
    let current = true;
    api.get(path, FastenerList.nullable()).then(
      (list) => current && setRead({ key, list }),
      // Without the list nothing is hidden as a fastener, and the model still shows.
      () => current && setRead({ key, list: null }),
    );
    return () => {
      current = false;
    };
  }, [path, made, key]);
  const list = read?.key === key ? read.list : undefined;
  const byPath = useMemo(() => new Map(list?.parts.flatMap((part) => part.paths.map((at) => [at, part] as const))), [list]);
  const paths = useMemo(() => list?.parts.filter(isFastener).flatMap((part) => part.paths) ?? NONE, [list]);
  const check = useMemo(() => list?.parts.filter((part) => part.found === "maybe" && part.marked === null) ?? [], [list]);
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
     * Saves the builder's answer for the part at `at`, for every part of its name. An answer that
     * only repeats what Kinemate was sure of takes the answer back instead.
     */
    mark(at: string, fastener: boolean) {
      const { found } = byPath.get(at) ?? NOT_FOUND;
      const same = found !== "maybe" && fastener === (found === "sure");
      const asked = ++sent.current;
      // Answers are saved one after another, so each saved list is newer than the one before. Another
      // revision may have come meanwhile: its list wins.
      const keep = (list: FastenerList | null) => setRead((now) => (now?.key === key ? { key, list } : now));
      const send = async () => {
        try {
          keep(await api.post(path, FastenerList, { window: windowId(), path: at, fastener: same ? null : fastener }));
        } catch (failure) {
          toast.error((failure as Error).message);
          // The file may still have changed, or another window saved meanwhile: read it again.
          if (asked === sent.current) await api.get(path, FastenerList.nullable()).then(keep, () => undefined);
        }
      };
      queue.current = queue.current.then(send);
      return queue.current;
    },
  };
}

export type Fasteners = ReturnType<typeof useFasteners>;

/**
 * A note at the bottom middle of the stage: how many fasteners hide, and **Show**, or **Hide** once
 * they show. On a desk it stands just above the chat's dock, which places it (`docked`). On a phone it stands under the builder's chip, where the selected part's card opens, so
 * it steps aside while that card is open (`covered`). In the builder's window, **Check** lists the parts that
 * may be fasteners, to answer yes or no for each, once for all its copies.
 */
export function FastenerNote({
  fasteners,
  hidden,
  canEdit,
  covered,
  onShow,
  onSelect,
  docked = false,
}: {
  fasteners: Fasteners;
  /** How many fasteners hide as a group. */
  hidden: number;
  canEdit: boolean;
  covered: boolean;
  /** Placed by the dock it stands on, not by itself. */
  docked?: boolean;
  onShow: (shown: boolean) => void;
  onSelect: (path: string) => void;
}) {
  const check = canEdit ? fasteners.check : [];
  const note = useRef<HTMLDivElement>(null);
  if (fasteners.paths.length === 0 && check.length === 0) return null;
  return (
    <div
      ref={note}
      role="status"
      className={cn(
        "veil flex items-center gap-2 py-[3px] pr-[3px] pl-3 text-[13px] whitespace-nowrap",
        docked ? "pointer-events-auto" : "absolute top-14 right-3",
        covered && !docked && "hidden",
      )}
    >
      {fasteners.paths.length > 0 && (
        <>
          {hidden > 0 ? `${hidden.toLocaleString("en")} ${hidden === 1 ? "fastener" : "fasteners"} hidden` : "Fasteners shown"}
          <Button variant="raised" size="sm" onClick={() => onShow(hidden > 0)}>
            {hidden > 0 ? "Show" : "Hide"}
          </Button>
        </>
      )}
      {check.length > 0 && <CheckList parts={check} note={note} onMark={(path, fastener) => void fasteners.mark(path, fastener)} onSelect={onSelect} alone={fasteners.paths.length === 0} />}
    </div>
  );
}

/**
 * The parts that may be fasteners, in a popover centred on the whole `note`, so it opens in the
 * middle of the stage: a title, what the answer does, then one row per part. A row's name selects
 * the part, to see it in 3D, and Yes or No answers for all its copies, which takes it off the list.
 */
function CheckList({
  parts,
  note,
  onMark,
  onSelect,
  alone,
}: {
  parts: FastenerPart[];
  note: RefObject<HTMLDivElement | null>;
  onMark: (path: string, fastener: boolean) => void;
  onSelect: (path: string) => void;
  alone: boolean;
}) {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="raised" size="sm" />}>
        {alone ? "Check fasteners" : "Check"} <Tag>{parts.length}</Tag>
      </PopoverTrigger>
      <PopoverContent aria-label="Check fasteners" anchor={note} side="top" sideOffset={8} collisionPadding={12} className="w-96 max-w-[calc(100vw-1.5rem)] p-0">
        <CardTop title="Check fasteners" tag={<Tag>{parts.length}</Tag>} info="Kinemate thinks these may be fasteners. One answer covers all copies of a part." />
        <ScrollArea className="max-h-72 border-t">
          <ul aria-label="Parts to check" className="flex flex-col px-1.5 py-1">
            {parts.map((part) => {
              const [first] = part.paths;
              return (
                <li key={part.name} className="flex h-9 items-center gap-1">
                  <Button variant="quiet" size="sm" title={part.name} className="min-w-0 flex-1 justify-start pl-1.5" onClick={() => onSelect(first)}>
                    <span className="truncate text-foreground">{part.name}</span>
                    <span className="shrink-0 text-muted-foreground">{part.paths.length === 1 ? "1 copy" : `${part.paths.length.toLocaleString("en")} copies`}</span>
                  </Button>
                  <div role="group" aria-label={`Is ${part.name} a fastener`} className="flex shrink-0 gap-0.5">
                    <Button variant="quiet" size="sm" onClick={() => onMark(first, true)}>
                      Yes
                    </Button>
                    <Button variant="quiet" size="sm" className="pr-1.5" onClick={() => onMark(first, false)}>
                      No
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
