"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { ProviderEntry } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { AppDialog, DialogHeading, FormFooter } from "@/components/app-dialog";
import { ErrorNote } from "@/components/error-note";
import { ProviderMark } from "@/components/provider-mark";
import { Reveal } from "@/components/reveal";
import { DOTS } from "@/components/status-dot";
import { DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { useProviderStatus } from "./ai-status";
import { Spinner } from "./check-parts";
import { PickedNeeds, useProviderSetup } from "./provider-setup";
import { PROVIDERS, type ProviderId, summaryOf } from "./providers";

/** Whether the list of AIs is open, and the one it shows first, if any. */
export type Connecting = { first?: ProviderId };

/**
 * The list of AIs over the page you are on, so you connect one without leaving your machine. It picks the first that
 * works, or `first`, and tests it. One that isn't ready shows its next step under its row. **Use** saves the AI once its
 * test passed, and the chat runs on it at once.
 */
export function ConnectAi({ open, onClose }: { open: Connecting | null; onClose: () => void }) {
  return (
    <AppDialog size="form" open={open !== null} onOpenChange={(next) => !next && onClose()}>
      {(close) => <Picks first={open?.first} close={close} />}
    </AppDialog>
  );
}

function Picks({ first, close }: { first?: ProviderId; close: () => void }) {
  const setup = useProviderSetup(true, first);
  const { refresh } = useProviderStatus();
  const router = useRouter();
  const save = useAction();
  const use = () =>
    save.run(async () => {
      await setup.keep();
      await refresh();
      // The page was drawn with the AI before, so the chat's bar learns its models.
      router.refresh();
      return close;
    });
  return (
    <>
      <DialogSheet>
        <DialogHeading title={t("provider.connect.title")} description={t("provider.connect.about")} />
        <fieldset disabled={save.pending} className="min-w-0 px-2 pt-3 pb-2">
          <RadioGroup aria-label={t("provider.name")} value={setup.id ?? ""} onValueChange={(next) => setup.choose(next as ProviderId)} disabled={save.pending} className="flex flex-col gap-0.5">
            {PROVIDERS.map(({ id, name }) => (
              <div key={id}>
                <Row id={id} name={name} entry={setup.entries[id]} setup={setup} />
                <Reveal show={setup.id === id}>
                  <PickedNeeds setup={setup} beside />
                </Reveal>
              </div>
            ))}
          </RadioGroup>
          <ErrorNote className="px-2 pt-2">{save.error}</ErrorNote>
        </fieldset>
      </DialogSheet>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (setup.passed) use();
        }}
      >
        <FormFooter note={t("provider.connect.later")} submitLabel={setup.info ? t("provider.use", { program: setup.info.name }) : t("provider.connect.name")} disabled={!setup.passed || save.pending} />
      </form>
    </>
  );
}

/** One AI: its logo, its name and how it is doing. At its end what it needs, or, once you picked it, how its test goes. */
function Row({ id, name, entry, setup }: { id: ProviderId; name: string; entry?: ProviderEntry; setup: ReturnType<typeof useProviderSetup> }) {
  const chosen = setup.id === id;
  const passed = chosen && setup.passed;
  const ready = passed || entry?.status.state === "ready";
  const problem = entry?.status.state === "problem" ? entry.status.check.problem : undefined;
  return (
    <Radio.Root value={id} aria-label={name} className="item row-tall relative grid w-full cursor-pointer focus-visible:z-10 grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-3 px-2 py-1.75 text-left">
      <ProviderMark kind={id} size={20} />
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-[13px] leading-4.5 font-medium text-foreground">{name}</span>
        <span className="flex items-center gap-1.5 text-xs leading-4 text-muted-foreground">
          {ready && <span aria-hidden className={cn("size-1.5 rounded-full", DOTS.ok)} />}
          {ready ? t("provider.state.ready") : summaryOf(entry, false).text}
        </span>
      </span>
      <span className="flex min-w-4 justify-end text-xs text-muted-foreground">
        {passed ? (
          <Check aria-label={t("provider.checks.state.passed")} size={16} className="text-foreground" />
        ) : chosen && setup.checks.running ? (
          <Spinner label={t("provider.checks.state.running")} />
        ) : (
          !chosen && (problem === "missing" ? t("provider.howToInstall") : problem === "signed-out" && t("ai.fixes.signIn"))
        )}
      </span>
    </Radio.Root>
  );
}
