"use client";

import { cn } from "cn";
import { type RefObject, useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";

type Props = {
  /** What it is for, for screen readers, such as "New name for Front". */
  label: string;
  /** The name as it is now. */
  name: string;
  maxLength: number;
  /** What gets the focus back after Enter or Escape, once the field is gone, so the keyboard keeps its place. */
  back: RefObject<HTMLElement | null>;
  className?: string;
  /** Why a typed name can't be used, or null. Enter then keeps the field open, and a click away keeps the old name. */
  problemOf?: (name: string) => string | null;
  /** Hears that reason, to show it beside the field, and null once you type on. */
  onProblem?: (problem: string | null) => void;
  /** Hears what is typed, such as to count it. */
  onType?: (typed: string) => void;
  /** Hears the new name, or nothing where the name stays. The field goes then. */
  onDone: (name?: string) => void;
};

/**
 * A name you type over in its place: all of it is chosen, so you can type at once. Enter or a click away
 * keeps the new name. Escape keeps the old one, and so does an empty field.
 */
export function RenameField({ label, name, maxLength, back, className, problemOf, onProblem, onType, onDone }: Props) {
  /** Set once the field is done with, so a rename ends once: by a key or by a click away. */
  const settled = useRef(false);
  const refocus = useRef(false);
  const [wrong, setWrong] = useState(false);
  const say = (problem: string | null) => {
    setWrong(problem !== null);
    onProblem?.(problem);
  };
  useEffect(
    () => () => {
      if (refocus.current) back.current?.focus();
    },
    [back],
  );
  const done = (typed: string) => {
    if (settled.current) return;
    settled.current = true;
    const next = typed.trim();
    onDone(next && next !== name ? next : undefined);
  };
  return (
    <Input
      aria-label={label}
      defaultValue={name}
      maxLength={maxLength}
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== "Escape") return;
        // What gets the focus back must not hear the key too, and Escape leaves a card round the field open.
        event.preventDefault();
        event.stopPropagation();
        const typed = event.currentTarget.value.trim();
        const problem = event.key === "Enter" && typed && typed !== name ? (problemOf?.(typed) ?? null) : null;
        if (problem) return say(problem);
        refocus.current = true;
        done(event.key === "Enter" ? event.currentTarget.value : name);
      }}
      onChange={(event) => {
        onType?.(event.currentTarget.value);
        if (wrong) say(null);
      }}
      onBlur={({ currentTarget: { value } }) => done(value.trim() && problemOf?.(value) ? name : value)}
      aria-invalid={wrong || undefined}
      className={cn("h-7", className)}
    />
  );
}
