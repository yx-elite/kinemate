"use client";

import { type ProviderKind, ProviderStatus } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { RefreshCw, Settings } from "lucide-react";
import Link from "next/link";
import { createContext, type ReactElement, type ReactNode, use, useState } from "react";
import { ProviderIcon } from "@/components/icons/provider";
import { SparklesIcon } from "@/components/icons/sparkles";
import { DOTS, type DotState } from "@/components/status-dot";
import { separatorClass } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { useNewestAnswer } from "@/hooks/use-newest-answer";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api } from "@/lib/api";
import { Reveal, Swap } from "@/components/reveal";
import { cn } from "cn";
import { Spinner } from "./check-parts";
import { CheckList, FixActions, useProviderChecks } from "./provider-checks";
import { kindName } from "./providers";
import { forgetModels } from "./use-providers";

type StatusState = { status: ProviderStatus | null; refresh: () => Promise<void> };

const StatusContext = createContext<StatusState>({ status: null, refresh: async () => {} });

/**
 * Holds the AI's quiet status for every screen in the app frame, so the sidebar and
 * Settings always agree. It asks the helper when the page shows and after every test.
 */
export function ProviderStatusProvider({ children }: { children: ReactNode }) {
  const [status = null, read] = useNewestAnswer<ProviderStatus>(() => api.get("provider", ProviderStatus));
  useReadWhileShown(read);
  const refresh = () => {
    forgetModels();
    return read();
  };
  return <StatusContext value={{ status, refresh }}>{children}</StatusContext>;
}

export const useProviderStatus = () => use(StatusContext);

/** The dot: green when ready, red with a problem, none when not chosen or still asking. */
export function statusDot(status: ProviderStatus | null): DotState | null {
  if (status?.state === "ready") return "ok";
  if (status?.state === "problem") return "bad";
  return null;
}

/** The AI whose mark shows: the one you chose, ready or not. With none yet, the sparkles show. */
export const chosenKind = (status: ProviderStatus | null): ProviderKind | null => (status && status.state !== "not-chosen" ? status.kind : null);

/** The full line, such as "Claude Code 2.1.337 · ready". */
export function statusLine(status: ProviderStatus | null): string {
  if (!status) return t("provider.line.checking");
  if (status.state === "not-chosen") return t("provider.line.setUp");
  const name = kindName(status.kind);
  if (status.state !== "ready") return t("provider.line.problem", { program: name });
  return t("provider.line.ready", { program: status.kind !== "api-key" && status.version ? `${name} ${status.version}` : name });
}

/** The AI menu: who the AI is, its status, the fix when there is a problem, and a few actions. Opened from `trigger`, a `PopoverTrigger`. */
export function AiStatusMenu({ trigger, side, align }: { trigger: ReactElement; side: "right" | "bottom"; align: "start" | "end" }) {
  const { status } = useProviderStatus();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      {trigger}
      <PopoverContent side={side} align={align} sideOffset={8}>
        <MenuBody status={status} close={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

const DIVIDER = <div className={separatorClass} />;

/** The header's two lines: who the AI is, and its status. */
function identity(status: ProviderStatus | null): { title: string; detail: string } {
  if (!status) return { title: t("provider.menu.title"), detail: t("provider.line.checking") };
  if (status.state === "not-chosen") return { title: t("provider.menu.notSetUp"), detail: t("provider.menu.choose") };
  if (status.state === "problem") return { title: kindName(status.kind), detail: t("provider.state.problem") };
  return { title: status.account ?? kindName(status.kind), detail: status.runsOn ?? statusLine(status) };
}

function MenuBody({ status, close }: { status: ProviderStatus | null; close: () => void }) {
  const { refresh } = useProviderStatus();
  const checks = useProviderChecks();
  const dot = statusDot(status);
  const chosen = chosenKind(status);
  const { title, detail } = identity(status);
  async function testAgain() {
    if (!chosen) return;
    await checks.run(chosen);
    await refresh();
  }
  return (
    <>
      <div className="flex items-center gap-2.5 px-2 pt-2 pb-2">
        <span className="tile relative size-8!">
          <Swap id={chosen ?? "sparkles"}>{chosen ? <ProviderIcon kind={chosen} size={16} /> : <SparklesIcon size={16} />}</Swap>
          {dot && <span aria-hidden className={cn("absolute -right-0.5 -bottom-0.5 box-content size-2 rounded-full border-2 border-popover transition-colors duration-300", DOTS[dot])} />}
        </span>
        <div className="flex min-w-0 flex-col">
          <p className="truncate text-[13px] leading-5 font-medium text-foreground" data-says={title}>
            {title}
          </p>
          <Swap id={detail} scale={0.97} className="min-w-0 origin-left">
            <p className={cn("truncate text-xs leading-4 text-muted-foreground", dot === "bad" && "text-bad")}>{detail}</p>
          </Swap>
        </div>
      </div>
      <Reveal show={!!checks.list}>
        {DIVIDER}
        <div className="px-2 py-1">
          {checks.list && (
            <CheckList
              narrow
              {...checks.list}
              onTryAgain={async (step) => {
                await checks.retry(step);
                await refresh();
              }}
            />
          )}
        </div>
      </Reveal>
      <Reveal show={!checks.list && status?.state === "problem"}>
        {status?.state === "problem" && (
          <div role="alert" className="flex flex-col items-start gap-2 px-2 pb-2.5">
            <p className="text-xs leading-4.5 text-muted-foreground">{status.check.message}</p>
            <FixActions fix={status.check.fix} onTryAgain={() => void testAgain()} />
          </div>
        )}
      </Reveal>
      {DIVIDER}
      <Reveal show={status?.state === "ready"}>
        <TestAgainRow running={checks.running} onClick={() => void testAgain()} />
      </Reveal>
      <SettingsLink label={t(chosen ? "settings.ai.name" : "provider.line.setUp")} close={close} />
    </>
  );
}

const ROW = "item flex h-7 w-full items-center gap-2 px-2 text-left text-[13px]";

function TestAgainRow({ running, onClick }: { running: boolean; onClick: () => void }) {
  return (
    <button type="button" className={ROW} disabled={running} onClick={onClick}>
      <Swap id={running ? "spinner" : "icon"}>{running ? <Spinner label={t("provider.testingRing")} /> : <RefreshCw size={14} />}</Swap>
      {t(running ? "provider.testing" : "provider.testAgain")}
    </button>
  );
}

function SettingsLink({ label, close }: { label: string; close: () => void }) {
  return (
    <Link href="/settings/ai" onClick={close} className={ROW}>
      <Settings size={14} />
      {label}
    </Link>
  );
}
