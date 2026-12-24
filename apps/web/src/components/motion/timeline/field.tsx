import { cn } from "cn";
import type { ReactNode } from "react";
import { Info } from "@/components/look/parts";

/**
 * One setting of the step's or the shot's card on a line: its name, an "i" for what it does when `info` says, and
 * its control over the rest of the width, so every control starts and ends on the same lines,
 * however wide the panel is. `short` gives a short name less room.
 */
export function Field({ label, info, short, children }: { label: string; info?: ReactNode; short?: boolean; children: ReactNode }) {
  return (
    <div className={cn("grid min-h-8 items-center gap-x-2", short ? "grid-cols-[3rem_minmax(0,1fr)]" : "grid-cols-[6.125rem_minmax(0,1fr)]")}>
      <Name label={label} info={info} />
      {children}
    </div>
  );
}

/** A setting with its name above its control, for two beside each other. `mark` stands after the name, such as "guess". */
export function Stack({ label, info, mark, children }: { label: string; info?: ReactNode; mark?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="flex h-5 min-w-0 items-center gap-1.5">
        <Name label={label} info={info} />
        {mark}
      </span>
      {children}
    </div>
  );
}

/** One fact under the title of a card: its small name, and what it is. A long one wraps, never cut. */
export function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-(length:--fs-note) leading-4 text-muted-foreground">{name}</dt>
      <dd className="text-(length:--fs-name) leading-4.5 font-semibold break-words tabular-nums">{children}</dd>
    </div>
  );
}

function Name({ label, info }: { label: string; info?: ReactNode }) {
  return (
    <span className="flex min-w-0 items-center gap-0.5 text-muted-foreground">
      <span className="truncate">{label}</span>
      {info && <Info label={label}>{info}</Info>}
    </span>
  );
}
