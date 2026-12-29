"use client";

import { CheckResult } from "@kinemate/schema";
import { t } from "@kinemate/words";
import type { ReactNode } from "react";
import { ProviderMark } from "@/components/provider-mark";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useProviderStatus } from "./ai-status";
import { Spinner } from "./check-parts";
import type { Connecting } from "./connect-ai";
import { idOf, infoOf } from "./providers";
import { endNote, useSignIn } from "./sign-in";

/** The problems that stop every run until you do something. Any other may be over by the time you send. */
const STOPS = ["missing", "signed-out", "too-old"] as const;

/** What holds the chat's box: the line that says so, and whether it has to stay in sight, because a sign-in waits for you. */
export type Blocked = { line: ReactNode; stays: boolean };

/**
 * The calm line over the chat's box while the AI you use can't run, such as after it signed you out, with the one button
 * that helps. Sign in starts at once where Kinemate can start it. Anything else opens the list of AIs (`onConnect`).
 * Undefined while nothing stops it.
 */
export function useBlocked(onConnect: (at: Connecting) => void): Blocked | undefined {
  const { status, refresh } = useProviderStatus();
  const kind = status?.state === "problem" ? status.kind : null;
  const { shown, start, cancel } = useSignIn(async () => {
    // A check makes the helper forget the "signed out" it kept.
    if (kind) await api.post("provider/check", CheckResult, { mode: kind, step: "signed-in" }).catch(() => undefined);
    await refresh();
  });
  if (status?.state !== "problem") return undefined;
  const { problem, fix } = status.check;
  const stops = STOPS.find((each) => each === problem);
  if (!stops) return undefined;
  const waiting = shown.state === "starting" || shown.state === "waiting";
  const signsIn = fix !== null && "action" in fix;
  const line = (
    <div role="status" className="flex min-h-7 items-center gap-2 text-(length:--fs-name) leading-4.5">
      <span className="grid size-4 shrink-0 place-items-center">{waiting ? <Spinner label={t("provider.signIn.waiting")} /> : <ProviderMark kind={status.kind} size={16} />}</span>
      <span className="min-w-0 flex-1">{waiting ? t("provider.stopped.signingIn") : (endNote(shown) ?? t(`provider.stopped.${stops}`, { program: infoOf(status.kind).name }))}</span>
      {waiting ? (
        <Button type="button" variant="raised" size="sm" disabled={shown.state === "starting"} onClick={() => void cancel()}>
          {t("common.cancel")}
        </Button>
      ) : (
        <Button type="button" size="sm" onClick={() => (signsIn ? void start() : onConnect({ first: idOf(status.kind) }))}>
          {t(stops === "missing" ? "provider.howToInstall" : stops === "too-old" ? "provider.howToUpdate" : "ai.fixes.signIn")}
        </Button>
      )}
    </div>
  );
  return { line, stays: waiting };
}
