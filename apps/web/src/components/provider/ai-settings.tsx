"use client";

import { CheckResult, type Provider, type ProviderEntry, type ProviderKind } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DeleteButton } from "@/components/delete-button";
import { Turn } from "@/components/reveal";
import { notSaved, useSavedChoices } from "@/components/saved-choices";
import { SectionCard } from "@/components/section-card";
import { SelectMenu } from "@/components/select-menu";
import { type AccountProps, PlanLimitsRow } from "@/components/settings/account-limits";
import { SettingsRow, SettingsStatus } from "@/components/settings/settings-card";
import { StatusDot } from "@/components/status-dot";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useWindows } from "@/lib/shortcuts";
import { statusLine, useProviderStatus } from "./ai-status";
import { CopyCommand } from "./check-parts";
import { FixActions, FoldingChecks, useProviderChecks } from "./provider-checks";
import { ApiKeyField, firstReady, isReady, ProviderTabs, useKeyField } from "./provider-choice";
import { detailOf, fixOf, idOf, infoOf, kindOf, modelFor, PROVIDERS, type ProviderId, type ProviderInfo, summaryOf } from "./providers";
import { useModelList, useProviders } from "./use-providers";

/**
 * Settings › AI: one card. Every AI that can run Kinora is a tab with its mark. Under the tabs, the one
 * you look at: its status, its plan limits, its key, its model and what is different about it, or for
 * one that isn't ready its next step. A click on a ready AI switches to it, and one you set up here
 * becomes the one you use once its ticks pass while its tab still shows; until then the AI you used
 * stays. Before you pick a tab, the AI you use shows, or with none the first on the list that works.
 * A tab you pick turns the card's rows to its AI at once (`Turn`). Picking a ready AI runs its test
 * on its own tab, so the rows turn only once: the tab's status, then its Active tag and its plan
 * limits, which open once the new AI's usage answers, with the Account and limits card.
 */
export function AiSettings({ provider, account }: { provider: Provider | null; account?: AccountProps | null }) {
  const chosen = provider?.kind ?? null;
  const active = chosen && idOf(chosen);
  const [picked, setPicked] = useState<ProviderId | null>(null);
  const { entries, refresh } = useProviders(chosen);
  const shown = picked ?? active ?? firstReady(entries) ?? PROVIDERS[0].id;
  const router = useRouter();
  const status = useProviderStatus();
  const checks = useProviderChecks();
  // After anything that may change which AI is used or how: the tabs, the sidebar's row and the page's own settings.
  // The tabs read on by themselves: a slow AI on another tab never holds up the page of the one you use.
  const settle = async () => {
    void refresh();
    await status.refresh();
    router.refresh();
  };
  // The ticks of the AI shown, saved as the one you use once they pass. Another tab clears them, and they never save after.
  const use = () => checks.run(kindOf(shown, chosen)).then(settle);
  // A tab you pick tests its AI once it is known to work, also when the helper answers after your click: once each time you pick it.
  // Ticks already on the tab, such as from Check again or a key, tested it, so it turning ready after them never asks again.
  const started = useRef<ProviderId | null>(null);
  const pickedReady = !!picked && isReady(entries[picked]);
  useEffect(() => {
    if (!picked || picked === active || !pickedReady || started.current === picked || checks.list) return;
    started.current = picked;
    void use();
    // Only when you pick a tab or its AI turns ready. The ticks must not start again as they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, pickedReady]);
  function pick(id: ProviderId) {
    setPicked(id);
    started.current = null;
    checks.reset();
  }
  return (
    <SectionCard
      title={t("provider.name")}
      description={<Turn id={active ?? "none"}>{active ? t("provider.runsOn", { program: infoOf(active).name }) : t("provider.notSetUp")}</Turn>}
    >
      <div className="px-4 pt-4">
        <ProviderTabs value={shown} onChange={pick} disabled={checks.saving} />
      </div>
      <Turn id={shown}>
        <ProviderCard info={infoOf(shown)} entry={entries[shown]} kind={kindOf(shown, chosen)} active={active === shown} checks={checks} onUse={use} settle={settle} account={account} />
      </Turn>
    </SectionCard>
  );
}

type CardProps = {
  info: ProviderInfo;
  /** Its quiet status, once the helper answered. */
  entry?: ProviderEntry;
  /** The way it runs now: for Claude Code, with your sign-in or your API key. */
  kind: ProviderKind;
  /** True for the AI you use. */
  active: boolean;
  checks: ReturnType<typeof useProviderChecks>;
  /** Runs its ticks, and makes it the one you use once they pass. */
  onUse: () => Promise<unknown>;
  /** Reads every AI's status again, and the page. */
  settle: () => Promise<unknown>;
  /** Who pays for the AI you use, for its plan limits. */
  account?: AccountProps | null;
};

/**
 * The rows of the AI on the chosen tab: its status with Test again or Use, or its next step (Sign in,
 * or the command that installs it, and Check again), and the ticks. Then its plan limits, its key,
 * its model and its note.
 */
function ProviderCard({ info, entry, kind, active, checks, onUse, settle, account }: CardProps) {
  const status = entry?.status;
  const ready = status?.state === "ready";
  const summary = summaryOf(entry, active);
  const problem = status?.state === "problem" && !checks.list ? status.check : null;
  const windows = useWindows();
  const test = () => void onUse();
  // The other way of an AI with two, such as Claude Code with your sign-in or with your API key: its ticks, then it is the one you use.
  const other = info.key && (kind !== info.key.mode ? info.key.mode : kind !== info.id ? info.id : null);

  return (
    // While its ticks run or a switch is saved, every action of the card waits, so nothing changes the AI under them.
    <fieldset disabled={checks.running || checks.saving} className="min-w-0">
      <dl className="divide-y divide-border/50">
        <SettingsStatus
          label={t("provider.state.name")}
          value={
            status && summary.dot ? (
              <span className="flex flex-wrap items-center gap-2">
                <StatusDot state={summary.dot}>{ready ? statusLine({ ...status, kind: info.id }) : summary.text}</StatusDot>
                {active && <Tag>{t("provider.state.active")}</Tag>}
              </span>
            ) : (
              <span className="text-muted-foreground">{t("provider.state.checking")}</span>
            )
          }
          detail={detailOf(entry)}
          action={
            ready && (
              <div className="flex items-center gap-1">
                {kind === "claude-code" && <SignOut onSignedOut={checks.reset} after={settle} />}
                <Button variant={active ? "raised" : "default"} size="sm" disabled={checks.running} onClick={test}>
                  {checks.running ? t("provider.testing") : active ? t("provider.testAgain") : t("provider.use", { program: info.name })}
                </Button>
              </div>
            )
          }
        >
          {problem && (
            <div className="flex flex-col items-start gap-2">
              <FixActions fix={fixOf(problem, info, windows)} onTryAgain={test} again={t("provider.checkAgain")} />
            </div>
          )}
          <FoldingChecks list={checks.list} onTryAgain={(step) => void checks.retry(step).then(settle)} className="border-t border-border/50" />
        </SettingsStatus>
        {account && <PlanLimitsRow {...account} show={active && ready} />}
        {info.key &&
          (entry?.keySaved ? (
            <SavedKey info={info} entry={entry} active={active} onRemoved={checks.reset} after={settle} use={other ? { label: t(other === info.key.mode ? "provider.key.use" : "provider.key.useSignIn"), run: () => void checks.run(other).then(settle) } : undefined} busy={checks.running} />
          ) : (
            <KeyRow keyOf={info.key} checks={checks} after={settle} />
          ))}
        {ready && <ModelRow kind={kind} name={info.name} />}
        {info.note && (
          <SettingsRow label={info.note.label()} description={"command" in info.note ? undefined : info.note.text()}>
            {"command" in info.note && <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">{info.note.text(<CopyCommand command={info.note.command} />)}</div>}
          </SettingsRow>
        )}
      </dl>
    </fieldset>
  );
}

/** Paste a key: the ticks run with it, and it is saved once it answered the test question. */
function KeyRow({ keyOf, checks, after }: { keyOf: NonNullable<ProviderInfo["key"]>; checks: ReturnType<typeof useProviderChecks>; after: () => void }) {
  const field = useKeyField(keyOf, checks, { after });
  return (
    <SettingsRow label={t("provider.key.name", { service: keyOf.service })} description={t("provider.key.about")}>
      <ApiKeyField {...field} />
    </SettingsRow>
  );
}

/**
 * A saved key, and Remove key, which asks first. Without its key, Claude Code's API key way can't reach
 * the AI, and another AI goes back to its own sign-in. Claude Code with your sign-in never used it, so
 * there `use` offers Use key: the ticks of its API key way, with the saved key. With the key, `use`
 * offers Use sign-in instead, and the key stays saved. `onRemoved` takes away the ticks the key passed:
 * they would hide the next step.
 */
function SavedKey({ info, entry, active, onRemoved, after, use, busy }: { info: ProviderInfo; entry: ProviderEntry; active: boolean; onRemoved: () => void; after: () => void; use?: { label: string; run: () => void }; busy: boolean }) {
  const { kind } = entry;
  const alone = kind === "api-key";
  return (
    <SettingsRow
      label={t("provider.key.name", { service: info.key!.service })}
      description={t("provider.key.kept")}
      action={
        <div className="flex items-center gap-1">
          {use && (
            <Button variant="raised" size="sm" className="-my-1" disabled={busy} onClick={use.run}>
              {use.label}
            </Button>
          )}
          <AskFirst label={t("provider.key.remove")} title={t("provider.key.removeAsk")} description={t("provider.key.removeAbout")} done={t("provider.key.removed")} atEdge run={() => api.delete("provider/key", { kind }).then(onRemoved)} after={after}>
            {alone && active ? t("provider.key.thenStops") : t(kind === "claude-code" ? "provider.key.thenKeeps" : "provider.key.thenGoesBack", { program: info.name })}
          </AskFirst>
        </div>
      }
    >
      <p className="text-foreground">{t("provider.key.saved")}</p>
    </SettingsRow>
  );
}

/**
 * The model Kinora runs on with this AI, from the AI's own list. Saved in settings.json; the chat's bar
 * changes the same one. An AI that can't list its models runs on its own default, and the row says so.
 */
function ModelRow({ kind, name }: { kind: ProviderKind; name: string }) {
  const { choices, chooseModel, errors } = useSavedChoices();
  const { models, asked } = useModelList(kind);
  return (
    <SettingsRow
      label={t("provider.model.name")}
      description={notSaved(errors.models) ?? (models.length > 0 || !asked ? t("provider.model.about") : t("provider.model.noList", { program: name }))}
      action={
        models.length > 0 ? (
          <SelectMenu label={t("provider.model.name")} value={modelFor(choices.models[kind], models, kind) ?? ""} options={models.map((model) => ({ value: model.id, label: model.name }))} onChange={(model) => chooseModel(kind, model)} />
        ) : (
          <span className="text-[13px] text-muted-foreground">{asked ? t("provider.model.ownDefault") : t("provider.model.asking", { program: name })}</span>
        )
      }
    />
  );
}

/**
 * Signs Claude Code out, after asking. Kinemate uses your own Claude Code login, so this signs it
 * out on the whole computer. Afterwards the status offers Sign in again.
 */
function SignOut({ onSignedOut, after }: { onSignedOut: () => void; after: () => void }) {
  const program = infoOf("claude-code").name;
  return (
    <AskFirst
      label={t("provider.signOut.name")}
      title={t("provider.signOut.ask", { program })}
      description={t("provider.signOut.about", { program, command: "claude auth logout" })}
      done={t("provider.signOut.done", { program })}
      run={async () => {
        const check = await api.post("provider/sign-out", CheckResult, {});
        if (!check.ok && check.problem !== "signed-out") throw new Error(check.message);
        onSignedOut();
      }}
      after={after}
    >
      {t("provider.signOut.warning", { program })}
    </AskFirst>
  );
}

/** The red-when-pointed button that asks first, then runs `run`, and `after` once it is done. */
function AskFirst({ label, title, description, done, run, after, atEdge, children }: { label: string; title: string; description: string; done: string; run: () => Promise<unknown>; after: () => void; atEdge?: boolean; children: string }) {
  return (
    <DeleteButton words label={label} className={atEdge ? "-my-1 -mr-2.5" : undefined} title={title} description={description} onDelete={run} done={done} onDone={after}>
      {children}
    </DeleteButton>
  );
}
