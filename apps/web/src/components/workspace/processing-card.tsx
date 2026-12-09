"use client";

import { type JobKind, type ModuleJob, shownName, type Step } from "@kinemate/schema";
import { Check } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { XIcon } from "@/components/icons/x";
import { ProgressBar } from "@/components/progress-bar";
import { StatusDot } from "@/components/status-dot";
import { cn } from "cn";

/** The steps of each job, in order, as the card lists them. Piece by piece starts with "cut". */
const STEPS: Record<JobKind, Step[]> = { scan: ["scan"], process: ["read", "shapes", "triangles", "parts", "model", "far"] };

/** Each step in words. */
export const STEP_WORDS: Record<Step, string> = {
  scan: "Reading the parts tree",
  cut: "Cutting into pieces",
  read: "Reading the file",
  shapes: "Building shapes",
  parts: "Making the part list",
  triangles: "Making triangles",
  model: "Making the 3D model",
  far: "Making the far view",
};

/** "about 1 min left", "about 20 s left" or "almost done": an estimate always says "about". */
function timeLeft(seconds: number): string {
  if (seconds < 5) return "almost done";
  if (seconds < 60) return `about ${Math.ceil(seconds / 10) * 10} s left`;
  return `about ${Math.round(seconds / 60)} min left`;
}

/** "2 min 10 s": how long a job has run. */
function duration(seconds: number): string {
  const whole = Math.floor(seconds);
  return whole < 60 ? `${whole} s` : `${Math.floor(whole / 60)} min ${whole % 60} s`;
}

/** What the running step has to say: a real count, or the estimate. */
export function stepDetail(job: ModuleJob): string | undefined {
  if (job.count) return `${job.count.done.toLocaleString()} of ${job.count.total.toLocaleString()} ${job.step === "cut" ? "pieces" : "shapes"}`;
  if (job.secondsLeft !== null) return timeLeft(job.secondsLeft);
  return undefined;
}

/** "Piece by piece · 3 of 12": which piece runs, once the file is cut. */
export function piecesLine({ pieces }: ModuleJob): string | undefined {
  if (!pieces) return undefined;
  return pieces.piece ? `Piece by piece · ${Math.min(pieces.piece.done + 1, pieces.piece.total)} of ${pieces.piece.total}` : "Piece by piece";
}

/** "19 GB": bytes of memory for people, rounded up. */
const gigabytes = (bytes: number) => `${Math.ceil(bytes / 1024 ** 3)} GB`;

/** The card's title: what runs, and where. */
export function jobTitle(job: ModuleJob): string {
  if (job.elsewhere) return `${shownName(job.elsewhere)}'s computer is ${job.kind === "scan" ? "reading the parts tree of" : "processing"} ${job.revision}`;
  return job.kind === "scan" ? `Reading the parts tree of ${job.revision}` : `Processing ${job.revision}`;
}

/**
 * A job on its way: each step, with a mark for the done ones, the bar and the time left under the
 * one that runs, and Cancel for the builder. `parts` is the parts tree's count, once it is read:
 * the processing card then starts with the table of contents, already done.
 */
export function ProcessingCard({ job, parts, canCancel, busy, onCancel, className }: { job: ModuleJob; parts?: number; canCancel: boolean; busy: boolean; onCancel: () => void; className?: string }) {
  const steps = job.pieces ? ["cut" as const, ...STEPS[job.kind]] : STEPS[job.kind];
  // While a piece is read, cutting is done.
  const at = job.step ? steps.indexOf(job.step) : -1;
  const done = (index: number) => index < at || (index === 0 && job.pieces?.piece != null);
  return (
    <section aria-label="Processing" className={cn("flex flex-col gap-3 p-4", className)}>
      <div className="flex items-center justify-between gap-4">
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">{jobTitle(job)}</span>
          {job.state === "waiting" && <span className="text-xs text-muted-foreground">Waiting its turn</span>}
          {job.pieces && job.state !== "waiting" && (
            <>
              <span className="truncate text-xs text-foreground">{piecesLine(job)}</span>
              <span className="text-xs text-muted-foreground">
                This file needs about {gigabytes(job.pieces.needs)} of memory and this computer has {gigabytes(job.pieces.has)}.
              </span>
            </>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-3">
          {job.seconds !== null && <span className="text-xs text-muted-foreground tabular-nums">{duration(job.seconds)}</span>}
          {canCancel && !job.elsewhere && (
            <ActionButton icon={XIcon} variant="quiet" size="sm" className="-mr-2.5" disabled={busy} onClick={onCancel}>
              Cancel
            </ActionButton>
          )}
        </span>
      </div>
      <ol aria-label="Steps" className="flex flex-col gap-2 text-[13px]">
        {job.kind === "process" && parts !== undefined && <StepRow state="done" label="Table of contents" detail={`${parts.toLocaleString()} parts`} />}
        {steps.map((step, index) => {
          const state = done(index) ? "done" : index === at && job.state === "running" ? "running" : "later";
          return (
            <StepRow key={step} state={state} label={STEP_WORDS[step]} detail={state === "running" ? stepDetail(job) : undefined}>
              {state === "running" && <ProgressBar label={STEP_WORDS[step]} value={job.progress ?? undefined} />}
            </StepRow>
          );
        })}
      </ol>
    </section>
  );
}

function StepRow({ state, label, detail, children }: { state: "done" | "running" | "later"; label: string; detail?: string; children?: React.ReactNode }) {
  return (
    <li aria-current={state === "running" ? "step" : undefined} className="flex flex-col gap-1.5">
      <span className="flex items-center gap-2.5">
        <span className="grid size-4 shrink-0 place-items-center">
          {state === "done" && <Check aria-label="Done" size={14} className="text-muted-foreground" />}
          {state === "running" && <StatusDot state="busy">{null}</StatusDot>}
          {state === "later" && <span aria-hidden className="size-1.5 rounded-full bg-muted-foreground/40" />}
        </span>
        <span className={cn("min-w-0 flex-1 truncate", state === "later" ? "text-muted-foreground" : "text-foreground")}>{label}</span>
        {detail && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{detail}</span>}
      </span>
      {children && <div className="pl-6.5">{children}</div>}
    </li>
  );
}
