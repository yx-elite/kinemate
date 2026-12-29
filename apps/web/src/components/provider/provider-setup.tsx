"use client";

import type { CheckProblem } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Check } from "lucide-react";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { z } from "zod";
import { ProviderMark } from "@/components/provider-mark";
import { Reveal } from "@/components/reveal";
import { DOTS } from "@/components/status-dot";
import { api } from "@/lib/api";
import { useWindows } from "@/lib/shortcuts";
import { Spinner } from "./check-parts";
import { FixActions, stoppedBy, useProviderChecks } from "./provider-checks";
import { ApiKeyField, firstReady, useKeyField } from "./provider-choice";
import { fixOf, infoOf, PROVIDERS, type ProviderId, type ProviderInfo } from "./providers";
import { useProviders } from "./use-providers";

/**
 * Picking the AI that runs Kinora, on the welcome page and in the list over a machine. Every AI on this computer is looked at at once, so the list is
 * ready before you get to it. Once the step shows (`active`), the first on the list that works, or `start`, is picked and tested,
 * without waiting for the slower ones further down. Picking a ready AI starts its ticks with its own sign-in. One that
 * isn't ready shows its next step instead (Sign in, or how to install it) and Check again, which starts its ticks. An
 * AI that takes an API key offers that way too, and starts the ticks when you check the key; a key that passes is kept
 * in the keychain. Nothing is chosen until `keep`, which saves the AI whose ticks passed.
 */
export function useProviderSetup(active: boolean, start?: ProviderId) {
  const [picked, setPicked] = useState<ProviderId | null>(start ?? null);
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
    if (!active || !id || !ready || started.current === id || keyFor === id) return;
    started.current = id;
    void checks.run(id, undefined, { save: false });
    // Only when the step shows, or another AI shows or turns ready. The ticks must not start again as they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, id, ready]);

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
  const keep = async () => {
    if (checks.unsaved) await api.post("provider", z.null(), { kind: checks.unsaved });
  };

  return { id, info, status, entries, checks, choose, checkAgain, keyFor, openKey: setKeyFor, keep, passed: checks.passed };
}

/**
 * Every AI as its logo, with a green dot on those that are ready on this computer. Under them, the one you pick: its name and
 * whether it works, or the one thing it needs. An API key is offered only to one that needs something: the others can take
 * one later, in Settings. While Continue saves (`saving`), all of it waits, so the AI saved is the one on screen.
 */
export function ProviderPicks({ setup, saving }: { setup: ReturnType<typeof useProviderSetup>; saving: boolean }) {
  const { id, info, entries, choose } = setup;
  return (
    <fieldset disabled={saving} className="flex min-w-0 flex-col items-center">
      <RadioGroup aria-label={t("provider.name")} value={id ?? ""} onValueChange={(next) => choose(next as ProviderId)} disabled={saving} className="flex gap-2">
        {PROVIDERS.map(({ id: each, name }) => (
          <Tooltip key={each}>
            <TooltipTrigger render={<Radio.Root value={each} aria-label={name} className="item relative grid size-14 cursor-pointer place-items-center" />}>
              <ProviderMark kind={each} size={24} />
              {entries[each]?.status.state === "ready" && <span aria-hidden className={cn("absolute top-1.5 right-1.5 size-1.5 rounded-full", DOTS.ok)} />}
            </TooltipTrigger>
            <TooltipContent side="bottom">{name}</TooltipContent>
          </Tooltip>
        ))}
      </RadioGroup>
      <div className="mt-6 min-h-12 w-full">
        <p className="text-sm leading-6 font-medium">{info?.name}</p>
        <PickedNeeds setup={setup} />
      </div>
    </fieldset>
  );
}

/**
 * How the AI you picked is doing: that its test runs or passed, or its next step, with the key field for one that takes a
 * key. `beside` is for a list, under the AI's own row: the row says how the test goes, the words start under its name, and
 * the install command shows at once.
 */
export function PickedNeeds({ setup: { id, info, status, checks, checkAgain, keyFor, openKey }, beside = false }: { setup: ReturnType<typeof useProviderSetup>; beside?: boolean }) {
  const stopped = stoppedBy(checks.list?.ticks);
  const problem = stopped ?? (status?.state === "problem" && !checks.list ? status.check : undefined);
  const typing = !!id && keyFor === id;
  return (
    <div className={cn(beside && "pr-2 pl-10")}>
      {!beside && (
        <Reveal show={!problem && !(typing && !checks.list)}>
          <p role="status" className="flex h-6 items-center justify-center gap-1.5 text-[13px] text-muted-foreground">
            {checks.passed ? (
              <>
                <Check aria-hidden className="size-4 text-ok" strokeWidth={2.5} />
                {t("provider.state.ready")}
              </>
            ) : (
              <>
                <Spinner label={t("provider.checks.state.running")} />
                {t("provider.state.checking")}
              </>
            )}
          </p>
        </Reveal>
      )}
      <Reveal show={!!info && !!problem && !typing}>{info && problem && <NextStep key={info.id} info={info} problem={problem} beside={beside} again={t(stopped ? "common.tryAgain" : "provider.checkAgain")} onCheck={stopped ? () => void checks.retry(stopped.step) : checkAgain} />}</Reveal>
      {info?.key && <KeyWay key={info.id} keyOf={info.key} checks={checks} offer={!!problem} open={typing} beside={beside} onOpen={() => openKey(info.id)} problem={typing ? stopped : undefined} />}
    </div>
  );
}

/** What an AI that isn't ready needs: why, then Sign in, or how to install it behind "How to install", and Check again. */
function NextStep({ info, problem, beside, again, onCheck }: { info: ProviderInfo; problem: CheckProblem; beside: boolean; again: string; onCheck: () => void }) {
  const windows = useWindows();
  const [open, setOpen] = useState(false);
  // In a list, the AI's row says these two already.
  const said = beside && (problem.problem === "missing" || problem.problem === "signed-out");
  const folded = problem.problem === "missing" && !open && !beside;
  return (
    <div role="group" aria-label={t("provider.nextStep")} className={cn("flex flex-col pb-1", beside ? "items-start gap-2 pt-2" : "items-center gap-3 [&>div]:justify-center")}>
      {!said && <p className="text-[13px] leading-6 text-balance text-muted-foreground">{problem.message}</p>}
      {folded ? (
        <Button variant="raised" size="sm" onClick={() => setOpen(true)}>
          {t("provider.howToInstall")}
        </Button>
      ) : (
        <FixActions fix={fixOf(problem, info, windows)} onTryAgain={onCheck} again={again} />
      )}
    </div>
  );
}

/** The other way for an AI that takes one: a quiet line that opens the key field, which then starts the ticks. `problem` is what stopped them. */
function KeyWay({ keyOf, checks, offer, open, beside, onOpen, problem }: { keyOf: NonNullable<ProviderInfo["key"]>; checks: ReturnType<typeof useProviderChecks>; offer: boolean; open: boolean; beside: boolean; onOpen: () => void; problem?: CheckProblem }) {
  const input = useRef<HTMLInputElement>(null);
  const field = useKeyField(keyOf, checks, { save: false });
  return (
    <>
      <Reveal show={offer && !open}>
        <Button
          variant="link"
          size="sm"
          className={beside ? "-ml-2.5" : "mt-1.5"}
          onClick={() => {
            onOpen();
            checks.reset();
            requestAnimationFrame(() => input.current?.focus());
          }}
        >
          {t("provider.key.useInstead")}
        </Button>
      </Reveal>
      <Reveal show={open} className="welcome-room">
        <div className="flex flex-col gap-2 pt-2">
          <ApiKeyField {...field} error={field.error ?? problem?.message} inputRef={input} />
          {!field.error && !problem && <p className="text-xs text-muted-foreground">{t("provider.key.kept")}</p>}
          {problem?.fix && "href" in problem.fix && (
            <a href={problem.fix.href} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "link", size: "sm" }), beside ? "-ml-2.5 self-start" : "self-center")}>
              {problem.fix.label}
            </a>
          )}
        </div>
      </Reveal>
    </>
  );
}
