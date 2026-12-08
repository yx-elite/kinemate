"use client";

import { CHECK_STEPS, CheckResult, type CheckProblem, type CheckStep, type Fix, type ProviderKind } from "@kinemate/schema";
import { ArrowUpRight, Check, X } from "lucide-react";
import { Reveal } from "@/components/reveal";
import { type ReactNode, useRef, useState } from "react";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { CopyCommand, Spinner } from "./check-parts";
import { SignIn } from "./sign-in";

/** One tick on the screen: not started, running, or done with its result. */
export type Tick = { step: CheckStep; state: "waiting" | "running" } | { step: CheckStep; state: "done"; result: CheckResult };

/** What each tick says when it is done, and while it runs. */
const LABELS: Record<CheckStep, { done: string; running: string }> = {
  installed: { done: "Claude Code is installed", running: "Looking for Claude Code…" },
  "signed-in": { done: "You are signed in", running: "Checking that you are signed in…" },
  "test-question": { done: "Test question answered", running: "Asking a test question…" },
  "key-works": { done: "The key works", running: "Trying the key…" },
  "key-saved": { done: "The key is saved in your keychain", running: "Saving the key…" },
};

/**
 * Runs the ticks for one way of talking to the AI, one at a time, and stops at the first problem.
 * Leave out `apiKey` to test the key saved in the keychain.
 */
export function useProviderChecks() {
  const [ticks, setTicks] = useState<Tick[] | null>(null);
  // Each run gets a number. A run that was replaced stops, and its late answers are dropped.
  const current = useRef(0);
  const last = useRef<{ mode: ProviderKind; apiKey?: string }>(null);

  async function run(mode: ProviderKind, apiKey?: string, from = 0): Promise<boolean> {
    const id = ++current.current;
    last.current = { mode, apiKey };
    const steps = CHECK_STEPS[mode];
    const update = (index: number, tick: Tick) => setTicks((before) => before && before.map((old, i) => (i === index ? tick : old)));
    setTicks((before) => steps.map((step, i) => (i < from && before?.[i]) || { step, state: "waiting" }));
    for (const [index, step] of steps.entries()) {
      if (index < from) continue;
      update(index, { step, state: "running" });
      const result = await askHelper(mode, step, apiKey);
      if (current.current !== id) return false;
      update(index, { step, state: "done", result });
      if (!result.ok) return false;
    }
    return true;
  }

  return {
    ticks,
    run,
    /** Runs again from `step`, with the same key as last time. */
    retry(step: CheckStep) {
      if (!last.current) return Promise.resolve(false);
      const { mode, apiKey } = last.current;
      return run(mode, apiKey, (CHECK_STEPS[mode] as readonly CheckStep[]).indexOf(step));
    },
    reset: () => {
      current.current++;
      setTicks(null);
    },
    passed: !!ticks && ticks.every((tick) => tick.state === "done" && tick.result.ok),
    running: !!ticks && ticks.some((tick) => tick.state === "running"),
  };
}

async function askHelper(mode: ProviderKind, step: CheckStep, apiKey?: string): Promise<CheckResult> {
  try {
    return await api.post("provider/check", CheckResult, { mode, step, apiKey });
  } catch (error) {
    return { step, ok: false, problem: "failed", message: (error as Error).message, fix: null };
  }
}

/** The ticks, top to bottom. A failed tick shows what went wrong, its fix and Try again. */
export function CheckList({ ticks, onTryAgain, narrow }: { ticks: Tick[]; onTryAgain: (step: CheckStep) => void; narrow?: boolean }) {
  return (
    <ol aria-label="Checks" className={cn("flex flex-col", !narrow && "divide-y divide-border/50")}>
      {ticks.map((tick) => (
        <TickRow key={tick.step} tick={tick} narrow={narrow} onTryAgain={() => onTryAgain(tick.step)} />
      ))}
    </ol>
  );
}

/** `narrow` keeps a passed tick's detail under its name, for a small menu. */
function TickRow({ tick, narrow, onTryAgain }: { tick: Tick; narrow?: boolean; onTryAgain: () => void }) {
  const label = LABELS[tick.step];
  const result = tick.state === "done" ? tick.result : null;
  const state = tick.state === "done" ? (tick.result.ok ? "passed" : "failed") : tick.state;
  return (
    <li data-step={tick.step} data-state={state} className={narrow ? "py-1.5" : "py-2.5"}>
      <div className={cn("grid grid-cols-[20px_minmax(0,1fr)] items-start gap-x-2.5", !narrow && "sm:grid-cols-[20px_minmax(0,1fr)_auto]")}>
        <span className="grid h-5 place-items-center">
          <TickIcon state={state} />
        </span>
        <span className={cn("text-sm leading-5", state === "waiting" && "text-muted-foreground", state === "failed" && "font-medium")}>
          {state === "running" ? label.running : label.done}
        </span>
        {result?.ok && (
          <span className={cn("col-start-2 text-xs leading-5 tabular-nums text-muted-foreground", !narrow && "sm:col-start-3 sm:text-right")}>
            {result.detail}
          </span>
        )}
        {result && !result.ok && (
          <span className={cn("col-start-2 text-xs leading-5 font-medium text-bad", !narrow && "sm:col-start-3 sm:text-right")}>Failed</span>
        )}
      </div>
      <Reveal show={!!result && !result.ok}>{result && !result.ok && <Problem problem={result} onTryAgain={onTryAgain} />}</Reveal>
    </li>
  );
}

function TickIcon({ state }: { state: "waiting" | "running" | "passed" | "failed" }) {
  if (state === "passed") return <Check aria-label="Passed" className="size-4 text-ok" strokeWidth={2.5} />;
  if (state === "failed") return <X aria-label="Failed" className="size-4 text-bad" strokeWidth={2.5} />;
  if (state === "running") return <Spinner label="Running" />;
  return <span aria-label="Not started" className="size-2 rounded-full border-[1.5px] border-muted-foreground/60" />;
}

/** What went wrong, the one thing to do about it, and Try again. */
function Problem({ problem, onTryAgain }: { problem: CheckProblem; onTryAgain: () => void }) {
  return (
    <div role="alert" className="mt-1.5 ml-[30px] flex flex-col items-start gap-2">
      <p className="text-[13px] leading-5 text-muted-foreground">{problem.message}</p>
      <FixActions fix={problem.fix} onTryAgain={onTryAgain} />
    </div>
  );
}

/** The one thing to do about a problem (Sign in, a command or a page), and Try again. */
export function FixActions({ fix, onTryAgain }: { fix: Fix | null; onTryAgain: () => void }) {
  const tryAgain = (
    <Button variant="raised" size="sm" className="min-w-24" onClick={onTryAgain}>
      Try again
    </Button>
  );
  return fix && "action" in fix ? <SignIn command={fix.command} onSignedIn={onTryAgain} tryAgain={tryAgain} /> : <OtherFix fix={fix} tryAgain={tryAgain} />;
}

/** A command to run, or a page to open, and Try again. */
function OtherFix({ fix, tryAgain }: { fix: Exclude<Fix, { action: "sign-in" }> | null; tryAgain: ReactNode }) {
  return (
    <>
      {fix && "command" in fix && (
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
          <span>{fix.label}</span>
          <CopyCommand command={fix.command} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {fix && "href" in fix && (
          <a href={fix.href} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "raised", size: "sm" })}>
            {fix.label}
            <ArrowUpRight className="-mr-0.5 text-muted-foreground" />
          </a>
        )}
        {tryAgain}
      </div>
    </>
  );
}
