"use client";

import type { ChosenRef } from "@kinemate/schema";
import { cn } from "cn";
import { createContext, Fragment, type ReactNode, use } from "react";
import { MENTION } from "./refs";

/** The numbered things of the chat on screen, and what a number in the words does. */
export type Refs = {
  refs: readonly ChosenRef[];
  /** The number under the pointer, whose pin lights up in 3D. */
  onLit?: (n: number | null) => void;
  /** Shows the thing in 3D. */
  onGo?: (ref: ChosenRef) => void;
};
const RefsContext = createContext<Refs>({ refs: [] });

/** Gives the chat under it its numbered things, so each "@1" in its words becomes that number's mark. */
export function RefsProvider({ value, children }: { value: Refs; children: ReactNode }) {
  return <RefsContext value={value}>{children}</RefsContext>;
}

/** A thing's number in a small round, as on its chip, in the words and on its pin in 3D. */
export function RefBadge({ n, className }: { n: number; className?: string }) {
  return <span data-ref-badge="" className={cn("inline-grid size-4 shrink-0 place-items-center rounded-full bg-foreground text-[10px] leading-none font-semibold text-background tabular-nums", className)}>{n}</span>;
}

/**
 * A number in the chat's words, written "@1": the round number of that thing. Pointing at it lights
 * its pin in 3D, and a click shows the thing there. A number the chat doesn't know stays as written.
 */
export function RefMark({ n }: { n: number }) {
  const { refs, onLit, onGo } = use(RefsContext);
  const ref = refs.find((found) => found.n === n);
  if (!ref) return <>@{n}</>;
  return (
    <button
      type="button"
      data-says={ref.words}
      aria-label={`${n}: ${ref.words}`}
      disabled={!onGo}
      onPointerEnter={() => onLit?.(n)}
      onPointerLeave={() => onLit?.(null)}
      onFocus={() => onLit?.(n)}
      onBlur={() => onLit?.(null)}
      onClick={() => onGo?.(ref)}
      className="focus-ring relative -top-px mx-px inline-grid cursor-pointer rounded-full align-middle disabled:cursor-default"
    >
      <RefBadge n={n} />
    </button>
  );
}

/**
 * A path or an id Kinora wrote out as code. When it is one of the chat's numbered things, its mark
 * and short name show in its place: a long path in the middle of a sentence is hard to read.
 */
export function RefCode({ children }: { children: ReactNode }) {
  const { refs } = use(RefsContext);
  const written = typeof children === "string" ? children.trim() : undefined;
  const ref = written && refs.find((found) => ("path" in found ? found.path : found.mover) === written);
  if (!ref) return <code className="code">{children}</code>;
  return (
    <>
      <RefMark n={ref.n} /> {ref.words}
    </>
  );
}

/** Plain words with each "@1" in them as that number's mark. */
export function WithRefs({ text }: { text: string }) {
  const parts = text.split(MENTION);
  // `split` with a group gives words and numbers by turns.
  return (
    <>
      {parts.map((part, at) => (
        <Fragment key={at}>{at % 2 === 1 ? <RefMark n={Number(part)} /> : part}</Fragment>
      ))}
    </>
  );
}
