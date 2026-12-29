"use client";

import { SignInState } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { Swap } from "@/components/reveal";
import { drawn } from "@/lib/drawn";
import { CopyCommand, Spinner } from "./check-parts";

/**
 * What the screen shows: the helper's sign-in, "starting" until the helper has started it, or why
 * the screen couldn't reach the helper.
 */
type Shown = SignInState | { state: "starting" } | { state: "unreachable"; message: string };

/**
 * Signs in with one click. The helper starts your own Claude Code's sign-in, which opens your
 * browser, and the screen waits until it ends. Signed in, `onSignedIn` runs the ticks again.
 */
export function useSignIn(onSignedIn: () => void) {
  const [shown, setShown] = useState<Shown>({ state: "idle" });
  // A closed menu stops asking. The sign-in itself goes on, and Sign in finds it again.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function start() {
    setShown({ state: "starting" });
    try {
      // Each question waits until something changes, so the screen learns at once without asking again and again.
      let state = await api.post("provider/sign-in", SignInState, {});
      while (mounted.current) {
        setShown(state);
        if (state.state !== "waiting") break;
        state = await api.get("provider/sign-in?wait", SignInState);
      }
      if (mounted.current && state.state === "done" && state.check.ok) onSignedIn();
    } catch (error) {
      if (mounted.current) setShown({ state: "unreachable", message: (error as Error).message });
    }
  }

  async function cancel() {
    try {
      await api.delete("provider/sign-in");
    } catch {
      // The sign-in still ends by itself after 5 minutes.
    }
  }

  return { shown, start, cancel };
}

/** A short note on how the last sign-in ended, or nothing. */
export function endNote(shown: Shown): string | null {
  if (shown.state === "unreachable") return shown.message;
  if (shown.state !== "done") return null;
  if (shown.ended === "timed-out") return t("provider.signIn.timedOut");
  if (shown.ended === "failed") return shown.message ?? (shown.check.ok ? null : shown.check.message);
  return null;
}

/**
 * The fix for "not signed in": Sign in, which opens your browser, or a command for a terminal.
 * While it waits, Cancel.
 */
export function SignIn({ command, onSignedIn, tryAgain }: { command: string; onSignedIn: () => void; tryAgain: ReactNode }) {
  const { shown, start, cancel } = useSignIn(onSignedIn);

  const waiting = shown.state === "starting" || shown.state === "waiting";
  return (
    <Swap id={waiting ? "waiting" : "idle"} scale={0.97} className="origin-left flex-col items-start gap-2">
      {waiting ? <Waiting starting={shown.state === "starting"} cancel={() => void cancel()} /> : <Idle note={endNote(shown)} start={() => void start()} command={command} tryAgain={tryAgain} />}
    </Swap>
  );
}

/** While the browser is open: what to do there, and Cancel. */
function Waiting({ starting, cancel }: { starting: boolean; cancel: () => void }) {
  return (
    <>
      <p role="status" className="flex items-center gap-2 text-[13px] leading-5 text-foreground">
        <Spinner label={t("provider.signIn.waiting")} />
        {t("provider.signIn.browser")}
      </p>
      {/* Cancel waits until the helper has started the sign-in, so it always has one to stop. */}
      <Button variant="raised" size="sm" className="mt-0.5 min-w-24" disabled={starting} onClick={cancel}>
        {t("common.cancel")}
      </Button>
    </>
  );
}

/** Sign in, Try again, and the terminal command for people who prefer it. */
function Idle({ note, start, command, tryAgain }: { note: string | null; start: () => void; command: string; tryAgain: ReactNode }) {
  return (
    <>
      {note && <p className="text-[13px] leading-5 text-muted-foreground">{note}</p>}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        <Button size="sm" className="min-w-24" onClick={start}>
          {t("ai.fixes.signIn")}
        </Button>
        {tryAgain}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{drawn("provider.signIn.orRun", { command: <CopyCommand command={command} /> })}</div>
    </>
  );
}
