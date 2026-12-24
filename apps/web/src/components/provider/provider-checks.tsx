"use client";

import { CHECK_STEPS, type CheckPassed, type CheckProblem, type CheckRequest, CheckResult, type CheckStep, type Fix, type ProviderKind } from "@kinemate/schema";
import { ArrowUpRight, Check, X } from "lucide-react";
import { Reveal } from "@/components/reveal";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useWindows } from "@/lib/shortcuts";
import { CopyCommand, Spinner } from "./check-parts";
import { fixOf, infoOf, type ProviderInfo } from "./providers";
import { SignIn } from "./sign-in";

/** One tick on the screen: not started, running, or done with its result. */
type Tick = { step: CheckStep; state: "waiting" | "running" } | { step: CheckStep; state: "done"; result: CheckResult };

/** What each tick says when it is done, and while it runs, for the program `name`. */
const labels = (name: string): Record<CheckStep, { done: string; running: string }> => ({
  installed: { done: `${name} is installed`, running: `Looking for ${name}…` },
  "signed-in": { done: "You are signed in", running: "Checking that you are signed in…" },
  "test-question": { done: "Test question answered", running: "Asking a test question…" },
  "key-works": { done: "The key works", running: "Trying the key…" },
  "key-saved": { done: "The key is saved in your keychain", running: "Saving the key…" },
});

/**
 * Runs the ticks for one way of talking to the AI, one at a time, and stops at the first problem.
 * Leave out `apiKey` to test the key saved in the keychain. Once the last tick passes, a typed key is
 * saved in the keychain (Claude's own "key-saved" tick does that for Claude), and the way is saved as
 * the one you use, unless `save` is false. Only the newest run saves: a run that was replaced
 * or cleared, such as the ticks of a tab you only looked at, never does, however late it answers.
 */
export function useProviderChecks() {
  const [ticks, setTicks] = useState<Tick[] | null>(null);
  // The AI the ticks on screen belong to, so they name its program.
  const [info, setInfo] = useState<ProviderInfo>();
  // Each run gets a number. A run that was replaced stops, and its late answers are dropped.
  const current = useRef(0);
  const last = useRef<{ mode: ProviderKind; apiKey?: string; save: boolean }>(null);
  // The way the ticks on screen test without saving it, if they do.
  const [unsaved, setUnsaved] = useState<ProviderKind | null>(null);
  // True while the way the ticks proved is being saved. The screen holds its tabs still meanwhile, so the save never lands on a tab you left.
  const [saving, setSaving] = useState(false);
  // False once the screen is gone: a late answer then never starts a save.
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);

  async function run(mode: ProviderKind, apiKey?: string, { from = 0, save = true } = {}): Promise<boolean> {
    const id = ++current.current;
    last.current = { mode, apiKey, save };
    setUnsaved(save ? null : mode);
    setInfo(infoOf(mode));
    const steps = CHECK_STEPS[mode];
    const update = (index: number, tick: Tick) => setTicks((before) => before && before.map((old, i) => (i === index ? tick : old)));
    setTicks((before) => steps.map((step, i) => (i < from && before?.[i]) || { step, state: "waiting" }));
    for (const [index, step] of steps.entries()) {
      if (index < from) continue;
      update(index, { step, state: "running" });
      const answer = await askHelper({ mode, step, apiKey });
      if (current.current !== id || !shown.current) return false;
      // The last tick passes only once the key typed (when its ticks don't save it themselves) and the way it proved are saved.
      // Only the newest run gets here, so an older key that answers late is never saved. A save that answers after the run was replaced is dropped too.
      const last = index === steps.length - 1;
      const keeps = answer.ok && last && !!apiKey && !(steps as readonly CheckStep[]).includes("key-saved");
      const saves = answer.ok && save && last;
      if (keeps || saves) setSaving(true);
      let result: CheckResult = answer;
      try {
        if (keeps && apiKey) result = await saveKey(mode, apiKey, answer);
        if (result.ok && saves && current.current === id && shown.current) result = await saveWay(mode, result);
      } finally {
        if (keeps || saves) setSaving(false);
      }
      if (current.current !== id || !shown.current) return false;
      update(index, { step, state: "done", result });
      if (!result.ok) return false;
    }
    return true;
  }

  return {
    /** The ticks and the AI they belong to, for `<CheckList>`. Null before the first run. */
    list: ticks && info ? { ticks, info } : null,
    run,
    /** Runs again from `step`, with the same key as the run on screen. Nothing once the ticks were cleared. */
    retry(step: CheckStep) {
      if (!last.current) return Promise.resolve(false);
      const { mode, apiKey, save } = last.current;
      return run(mode, apiKey, { from: (CHECK_STEPS[mode] as readonly CheckStep[]).indexOf(step), save });
    },
    reset: () => {
      current.current++;
      last.current = null;
      setTicks(null);
    },
    /** The way the ticks on screen tested without saving it, which `POST provider` saves. Null when they saved it themselves. */
    unsaved,
    passed: !!ticks && allPassed(ticks),
    saving,
    running: !!ticks && ticks.some((tick) => tick.state === "running"),
  };
}

async function askHelper(request: CheckRequest): Promise<CheckResult> {
  try {
    return await api.post("provider/check", CheckResult, request);
  } catch (error) {
    return failed(request.step, error);
  }
}

/** Saves `mode` as the way you use, once its last tick (`passed`) passed. */
async function saveWay(mode: ProviderKind, passed: CheckPassed): Promise<CheckResult> {
  try {
    await api.post("provider", z.null(), { kind: mode });
    return passed;
  } catch (error) {
    return failed(passed.step, error);
  }
}

/** Saves the key typed for `mode` in the keychain, once its last tick (`passed`) passed with it. */
async function saveKey(mode: ProviderKind, apiKey: string, passed: CheckPassed): Promise<CheckResult> {
  try {
    const saved = await api.post("provider/key", CheckResult, { kind: mode, apiKey });
    return saved.ok ? { ...passed, detail: `${passed.detail} · ${saved.detail}` } : saved;
  } catch (error) {
    return failed(passed.step, error);
  }
}

const failed = (step: CheckStep, error: unknown): CheckProblem => ({ step, ok: false, problem: "failed", message: (error as Error).message, fix: null });

/** How long the ticks stay open once the last one passed, so you see it pass before they fold. */
const FOLD_AFTER_MS = 1200;

/** The ticks whose words say how the test question went: it is asked by the test question tick, or by the key's. */
const ANSWERED: readonly CheckStep[] = ["test-question", "key-works"];

/** Every tick passed, in one line, with how the test question went, such as "3 checks passed · Answered in 2.2 s · US $0.0003". */
function passedText(ticks: readonly Tick[]): string {
  const answered = ticks.find((tick) => ANSWERED.includes(tick.step));
  const words = answered?.state === "done" && answered.result.ok ? answered.result.detail : "";
  return [`${ticks.length} checks passed`, words].filter(Boolean).join(" · ");
}

/** What stopped the ticks, or nothing while they run or once they passed. */
export function stoppedBy(ticks: readonly Tick[] | undefined): CheckProblem | undefined {
  const last = ticks?.findLast((tick) => tick.state === "done");
  return last?.result.ok === false ? last.result : undefined;
}

const allPassed = (ticks: readonly Tick[]) => ticks.every((tick) => tick.state === "done" && tick.result.ok);

/**
 * The ticks of one AI, opening while they run. Once every tick passed they fold away a moment later
 * into one line that says so, which opens them again. Ticks with a failed one never fold: it stays
 * open with its fix. `className` goes on the box around the open ticks.
 */
export function FoldingChecks({ list, onTryAgain, className }: { list: { ticks: Tick[]; info: ProviderInfo } | null; onTryAgain: (step: CheckStep) => void; className?: string }) {
  const ticks = list?.ticks ?? null;
  const passed = !!ticks && allPassed(ticks);
  // The passed ticks whose moment is over, and those you opened again. A new run brings new ticks, which start open.
  const [over, setOver] = useState<Tick[] | null>(null);
  const [reopened, setReopened] = useState<Tick[] | null>(null);
  useEffect(() => {
    if (!passed) return;
    const timer = setTimeout(() => setOver(ticks), FOLD_AFTER_MS);
    return () => clearTimeout(timer);
  }, [passed, ticks]);
  const folded = passed && over === ticks && reopened !== ticks;
  return (
    <>
      <Reveal show={!!list && !folded}>
        {list && (
          <div className={className}>
            <CheckList {...list} onTryAgain={onTryAgain} />
          </div>
        )}
      </Reveal>
      <Reveal show={folded}>
        {ticks && (
          <Button variant="link" size="sm" className="-ml-1.5 h-auto min-h-7 max-w-full justify-start py-1 text-left whitespace-normal" onClick={() => setReopened(ticks)}>
            <Check aria-hidden className="size-4 text-ok" strokeWidth={2.5} />
            <span>{passedText(ticks)}</span>
          </Button>
        )}
      </Reveal>
    </>
  );
}

/** The ticks of one AI, top to bottom. A failed tick shows what went wrong, its fix and Try again. */
export function CheckList({ ticks, info, onTryAgain, narrow }: { ticks: Tick[]; info: ProviderInfo; onTryAgain: (step: CheckStep) => void; narrow?: boolean }) {
  return (
    <ol aria-label="Checks" className={cn("flex flex-col", !narrow && "divide-y divide-border/50")}>
      {ticks.map((tick) => (
        <TickRow key={tick.step} tick={tick} info={info} narrow={narrow} onTryAgain={() => onTryAgain(tick.step)} />
      ))}
    </ol>
  );
}

/** `narrow` keeps a passed tick's detail under its name, for a small menu. */
function TickRow({ tick, info, narrow, onTryAgain }: { tick: Tick; info: ProviderInfo; narrow?: boolean; onTryAgain: () => void }) {
  const label = labels(info.name)[tick.step];
  const windows = useWindows();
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
      <Reveal show={!!result && !result.ok}>{result && !result.ok && <Problem problem={result} fix={fixOf(result, info, windows)} onTryAgain={onTryAgain} />}</Reveal>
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
function Problem({ problem, fix, onTryAgain }: { problem: CheckProblem; fix: Fix | null; onTryAgain: () => void }) {
  return (
    <div role="alert" className="mt-1.5 ml-[30px] flex flex-col items-start gap-2">
      <p className="text-[13px] leading-5 text-muted-foreground">{problem.message}</p>
      <FixActions fix={fix} onTryAgain={onTryAgain} />
    </div>
  );
}

/** The one thing to do about a problem (Sign in, a command or a page), and Try again, or `again` for another word. */
export function FixActions({ fix, onTryAgain, again = "Try again" }: { fix: Fix | null; onTryAgain: () => void; again?: string }) {
  const tryAgain = (
    <Button variant="raised" size="sm" className="min-w-24" onClick={onTryAgain}>
      {again}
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
            <span>{fix.label}</span>
            <ArrowUpRight aria-hidden className="-mr-0.5" />
          </a>
        )}
        {tryAgain}
      </div>
    </>
  );
}
