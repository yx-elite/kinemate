"use client";

import { type ProviderKind, ProviderStatus } from "@kinemate/schema";
import Link from "next/link";
import { createContext, type ReactElement, type ReactNode, use, useState } from "react";
import { useIconHover } from "@/components/animated-icon";
import { ClaudeIcon } from "@/components/icons/claude";
import { RefreshCWIcon } from "@/components/icons/refresh-cw";
import { SettingsIcon } from "@/components/icons/settings";
import { SparklesIcon } from "@/components/icons/sparkles";
import { DOTS, type DotState } from "@/components/status-dot";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api } from "@/lib/api";
import { Reveal, Swap } from "@/components/reveal";
import { cn } from "cn";
import { Spinner } from "./check-parts";
import { CheckList, FixActions, useProviderChecks } from "./provider-checks";

type StatusState = { status: ProviderStatus | null; refresh: () => Promise<void> };

const StatusContext = createContext<StatusState>({ status: null, refresh: async () => {} });

/**
 * Holds the AI's quiet status for every screen in the app frame, so the rail and
 * Settings always agree. It asks the helper when the page shows and after every test.
 */
export function ProviderStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ProviderStatus | null>(null);
  async function refresh() {
    try {
      setStatus(await api.get("provider", ProviderStatus));
    } catch {
      // Keep the last answer. The next look at the page asks again.
    }
  }
  useReadWhileShown(() => void refresh());
  return <StatusContext value={{ status, refresh }}>{children}</StatusContext>;
}

export const useProviderStatus = () => use(StatusContext);

export const KIND_NAMES: Record<ProviderKind, string> = { "claude-code": "Claude Code", "api-key": "API key" };

/** The dot: green when ready, red with a problem, none when not chosen or still asking. */
export function statusDot(status: ProviderStatus | null): DotState | null {
  if (status?.state === "ready") return "ok";
  if (status?.state === "problem") return "bad";
  return null;
}

/** The full line, such as "Claude Code 2.1.337 · ready". */
export function statusLine(status: ProviderStatus | null): string {
  if (!status) return "Checking the AI…";
  if (status.state === "not-chosen") return "Set up AI";
  if (status.state === "ready" && status.kind === "claude-code") return `Claude Code ${status.version} · ready`;
  return `${KIND_NAMES[status.kind]} · ${status.state === "ready" ? "ready" : "needs a fix"}`;
}

/** The AI menu: who the AI is, its status, the fix when there is a problem, and a few actions. Opened from `trigger`. */
export function AiStatusMenu({ trigger, side, align }: { trigger: ReactElement; side: "right" | "bottom"; align: "start" | "end" }) {
  const { status } = useProviderStatus();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverContent side={side} align={align} sideOffset={8}>
        <MenuBody status={status} close={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

const DIVIDER = <div className="-mx-1 my-1 h-px bg-border/60" />;

/** The header's two lines: who the AI is, and its status. */
function identity(status: ProviderStatus | null): { title: string; detail: string } {
  if (!status) return { title: "AI", detail: "Checking the AI…" };
  if (status.state === "not-chosen") return { title: "AI not set up", detail: "Choose how Kinemate talks to the AI." };
  if (status.state === "problem") return { title: KIND_NAMES[status.kind], detail: "Needs a fix" };
  return { title: status.account ?? KIND_NAMES[status.kind], detail: statusLine(status) };
}

function MenuBody({ status, close }: { status: ProviderStatus | null; close: () => void }) {
  const { refresh } = useProviderStatus();
  const checks = useProviderChecks();
  const dot = statusDot(status);
  const chosen = status && status.state !== "not-chosen" ? status.kind : null;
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
          <Swap id={dot === "ok" ? "claude" : "sparkles"}>{dot === "ok" ? <ClaudeIcon size={16} /> : <SparklesIcon size={16} />}</Swap>
          {dot && <span aria-hidden className={cn("absolute -right-0.5 -bottom-0.5 box-content size-2 rounded-full border-2 border-popover transition-colors duration-300", DOTS[dot])} />}
        </span>
        <div className="flex min-w-0 flex-col">
          <p className="truncate text-[13px] leading-5 font-medium text-foreground" title={title}>
            {title}
          </p>
          <Swap id={detail} scale={0.97} className="min-w-0 origin-left">
            <p className={cn("truncate text-xs leading-4 text-muted-foreground", dot === "bad" && "text-bad")}>{detail}</p>
          </Swap>
        </div>
      </div>
      <Reveal show={!!checks.ticks}>
        {DIVIDER}
        <div className="px-2 py-1">
          {checks.ticks && (
            <CheckList
              narrow
              ticks={checks.ticks}
              onTryAgain={async (step) => {
                await checks.retry(step);
                await refresh();
              }}
            />
          )}
        </div>
      </Reveal>
      <Reveal show={!checks.ticks && status?.state === "problem"}>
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
      <SettingsLink label={chosen ? "AI settings" : "Set up AI"} close={close} />
    </>
  );
}

const ROW = "item flex h-7 w-full items-center gap-2 px-2 text-left text-[13px]";

function TestAgainRow({ running, onClick }: { running: boolean; onClick: () => void }) {
  const { ref, hover } = useIconHover();
  return (
    <button type="button" className={ROW} disabled={running} onClick={onClick} {...hover}>
      <Swap id={running ? "spinner" : "icon"}>{running ? <Spinner label="Testing" /> : <RefreshCWIcon ref={ref} size={15} />}</Swap>
      {running ? "Testing…" : "Test again"}
    </button>
  );
}

function SettingsLink({ label, close }: { label: string; close: () => void }) {
  const { ref, hover } = useIconHover();
  return (
    <Link href="/settings/ai" onClick={close} className={ROW} {...hover}>
      <SettingsIcon ref={ref} size={15} />
      {label}
    </Link>
  );
}
