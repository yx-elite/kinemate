"use client";

import type { CheckProblem } from "@kinemate/schema";
import { Button } from "@/components/ui/button";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { api } from "@/lib/api";
import { useWindows } from "@/lib/shortcuts";
import { Spinner } from "./check-parts";
import { FixActions, FoldingChecks, useProviderChecks } from "./provider-checks";
import { ApiKeyField, firstReady, ProviderTabs, useKeyField } from "./provider-choice";
import { fixOf, infoOf, PROVIDERS, type ProviderId, type ProviderInfo } from "./providers";
import { useProviders } from "./use-providers";

/**
 * Pick the AI that runs Kinora from the tabs, then watch the ticks prove it works. Each AI shows as
 * soon as it answered: the first on the list that works is picked and tested at once, without waiting
 * for the slower ones further down. Picking a ready AI starts its ticks with its own sign-in. One that
 * isn't ready shows its next step instead (Sign in, or how to install it) and Check again, which starts
 * its ticks. An AI that takes an API key offers that way too, and starts the ticks when you check the
 * key; a key that passes is kept in the keychain. Nothing is chosen until Continue: `children` places
 * the tabs and ticks (`body`) and its own buttons, learns whether every tick has passed, and gets
 * `keep`, which saves the AI whose ticks passed.
 */
export function ProviderSetup({ children }: { children: (body: ReactNode, state: { passed: boolean; keep: () => Promise<void> }) => ReactNode }) {
  const [picked, setPicked] = useState<ProviderId | null>(null);
  const checks = useProviderChecks();
  const { entries, refresh } = useProviders(null);
  // Until you pick one, the first AI that works, or the first on the list for its next step.
  const first = firstReady(entries);
  const id = picked ?? (first === undefined ? null : (first ?? PROVIDERS[0].id));
  const info = id && infoOf(id);
  const status = id && entries[id]?.status;
  const ready = status?.state === "ready";

  // The AI whose key field you opened: its ticks are the key's, so its sign-in never starts its own over them.
  const [keyFor, setKeyFor] = useState<ProviderId | null>(null);
  // The AI shown starts its ticks once it is known to work, by itself or after you picked it: once each time it is shown.
  const started = useRef<ProviderId | null>(null);
  useEffect(() => {
    if (!id || !ready || started.current === id || keyFor === id) return;
    started.current = id;
    void checks.run(id, undefined, { save: false });
    // Only when another AI shows or turns ready. The ticks must not start again as they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, ready]);

  function choose(next: ProviderId) {
    setPicked(next);
    setKeyFor(null);
    started.current = null;
    checks.reset();
  }

  // After a sign-in or an install: the ticks prove it, and then the tabs learn it. Asked only after the
  // ticks, which forget the status kept for a minute, so the tabs never take the old "not signed in" again.
  function checkAgain() {
    if (!id) return;
    started.current = id;
    void checks.run(id, undefined, { save: false }).finally(() => void refresh());
  }

  // Nothing is saved before Continue: the ticks tested the AI, and a key's ticks only kept the key.
  // While Continue saves, the tabs and the AI's actions wait, so the AI saved is the one on screen.
  const [keeping, setKeeping] = useState(false);
  const keep = async () => {
    if (!checks.unsaved) return;
    setKeeping(true);
    try {
      await api.post("provider", z.null(), { kind: checks.unsaved });
    } finally {
      setKeeping(false);
    }
  };

  const body = (
    <fieldset disabled={keeping} className="flex min-w-0 flex-col">
      <ProviderTabs value={id} onChange={choose} wide />
      {!status && (
        <p role="status" className="pane mt-3 flex items-center gap-2 px-4 py-3 text-[13px] text-muted-foreground">
          <Spinner label="Looking" />
          Looking for {info ? info.name : "AIs"} on this computer…
        </p>
      )}
      {info && status?.state === "problem" && !checks.list && <NextStep key={`step-${info.id}`} info={info} problem={status.check} onCheck={checkAgain} />}
      {/* Each part carries its own space above, so the space grows and shrinks with it. */}
      <FoldingChecks list={checks.list} onTryAgain={(step) => void checks.retry(step)} className="pane mt-3 px-4 py-1.5" lineClassName="mt-3 px-4" />
      {info && info.key && <KeyWay key={`key-${info.id}`} keyOf={info.key} checks={checks} open={keyFor === info.id} onOpen={() => setKeyFor(info.id)} />}
    </fieldset>
  );
  return children(body, { passed: checks.passed, keep });
}

/**
 * What an AI that isn't ready needs: why, then Sign in, or how to install it behind "How to install",
 * and Check again.
 */
function NextStep({ info, problem, onCheck }: { info: ProviderInfo; problem: CheckProblem; onCheck: () => void }) {
  const windows = useWindows();
  const [open, setOpen] = useState(false);
  const folded = problem.problem === "missing" && !open;
  return (
    <div role="group" aria-label="Next step" className="pane mt-3 flex flex-col items-start gap-2 px-4 py-3">
      <p className="text-[13px] leading-5 text-muted-foreground">{problem.message}</p>
      {folded ? (
        <Button variant="raised" size="sm" onClick={() => setOpen(true)}>
          How to install
        </Button>
      ) : (
        <FixActions fix={fixOf(problem, info, windows)} onTryAgain={onCheck} again="Check again" />
      )}
    </div>
  );
}

/** The other way for an AI that takes one: a quiet line that opens the key field, which then starts the ticks. */
function KeyWay({ keyOf, checks, open, onOpen }: { keyOf: NonNullable<ProviderInfo["key"]>; checks: ReturnType<typeof useProviderChecks>; open: boolean; onOpen: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const field = useKeyField(keyOf, checks, { save: false });
  if (!open) {
    return (
      <Button
        variant="link"
        size="sm"
        className="mt-2 -ml-2.5 self-start"
        onClick={() => {
          onOpen();
          checks.reset();
          requestAnimationFrame(() => input.current?.focus());
        }}
      >
        Use an API key instead
      </Button>
    );
  }
  return (
    <div className="mt-4 border-t border-border/50 pt-4">
      <ApiKeyField {...field} inputRef={input} />
    </div>
  );
}
