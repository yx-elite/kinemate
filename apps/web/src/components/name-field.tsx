"use client";

import { type Said, told } from "@kinemate/words";
import { type ReactNode, useId } from "react";
import { Input } from "@/components/ui/input";

/** From this share of the most characters on, a name says how many it has. */
const NEARLY = 0.75;

/** How many characters of a name are used, such as "36/40". Nothing for a short one. */
export const NameCount = ({ typed, most }: { typed: string; most: number }) =>
  typed.length >= most * NEARLY && (
    <span className="text-xs text-muted-foreground tabular-nums">
      {typed.length}/{most}
    </span>
  );

/** A labelled name box, with the problem (if any) written under it. */
export function NameField({ label, value, onChange, problem: wrong, placeholder, hint, maxLength, most, type, disabled }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  problem?: string | Said | null;
  placeholder: string;
  hint?: ReactNode;
  maxLength?: number;
  /** The most characters of a name. It says how many are used once most of them are. */
  most?: number;
  /** "password" hides what is typed, such as an API key. */
  type?: "text" | "password" | "url";
  disabled?: boolean;
}) {
  const id = useId();
  const problem = wrong && typeof wrong === "object" ? told(wrong) : wrong;
  return (
    <div className="grid gap-1.5">
      <span className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium">
          {label}
        </label>
        {most !== undefined && <NameCount typed={value} most={most} />}
      </span>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        maxLength={most ?? maxLength}
        disabled={disabled}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={!!problem}
        aria-describedby={problem || hint ? `${id}-note` : undefined}
        className="text-sm md:text-sm"
      />
      {(problem || hint) && (
        <p id={`${id}-note`} role={problem ? "alert" : undefined} className={problem ? "text-[13px] text-bad" : "text-[12.5px] break-words text-muted-foreground"}>
          {problem ?? hint}
        </p>
      )}
    </div>
  );
}
