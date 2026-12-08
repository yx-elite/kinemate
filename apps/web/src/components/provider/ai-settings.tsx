"use client";

import { CheckResult, type Provider } from "@kinemate/schema";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import { toast } from "sonner";
import { AppDialog, DialogHeading, FormFooter } from "@/components/app-dialog";
import { ErrorNote } from "@/components/error-note";
import { SettingsCard, SettingsRow, SettingsStatus } from "@/components/settings/settings-card";
import { StatusDot } from "@/components/status-dot";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogClose, DialogFooter, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";
import { KIND_NAMES, statusDot, statusLine, useProviderStatus } from "./ai-status";
import { CheckList, useProviderChecks } from "./provider-checks";
import { ProviderSetup } from "./provider-setup";
import { SignIn } from "./sign-in";

const KIND_TEXT: Record<Provider["kind"], string> = {
  "claude-code": "Runs Claude Code on this computer, with your own sign-in and plan.",
  "api-key": "Your own Anthropic API key. You pay for what you use.",
};

/** Settings → AI settings: what is chosen, whether it works, and the saved key. */
export function AiSettings({ provider }: { provider: Provider | null }) {
  if (!provider) {
    return (
      <SettingsCard
        title="How Kinemate talks to the AI"
        description="Choose Claude Code or your own Anthropic API key."
        actions={<ChooseProvider label="Set up…" primary />}
      >
        <SettingsStatus
          label="Status"
          value="Not set up yet"
          detail="Kinemate needs the AI to suggest how a machine moves. Choose how it talks to the AI."
        />
      </SettingsCard>
    );
  }

  return (
    <SettingsCard
      title={
        <>
          <span>{KIND_NAMES[provider.kind]}</span>
          <Tag>Active</Tag>
        </>
      }
      description={KIND_TEXT[provider.kind]}
      actions={<ChooseProvider label="Change…" />}
    >
      <StatusBlock kind={provider.kind} />
      {provider.kind === "api-key" && (
        <SettingsRow label="API key" description="Kept in this computer's keychain, never in a file." action={<RemoveKey />}>
          <p className="text-foreground">Saved in your keychain</p>
        </SettingsRow>
      )}
    </SettingsCard>
  );
}

/**
 * The status from the quiet check, and Test again, which runs all three ticks. In Claude Code
 * mode it offers Sign out while signed in, and Sign in while signed out.
 */
function StatusBlock({ kind }: { kind: Provider["kind"] }) {
  const { status, refresh } = useProviderStatus();
  const checks = useProviderChecks();
  const dot = statusDot(status);
  const problem = status?.state === "problem" && !checks.ticks ? status.check : null;
  const detail = problem ? problem.message : status?.state === "ready" ? "Everything looks good. Run a full test any time." : undefined;
  const testAgain = async () => {
    await checks.run(kind);
    await refresh();
  };

  return (
    <SettingsStatus
      label="Status"
      value={dot ? <StatusDot state={dot}>{statusLine(status)}</StatusDot> : <span className="text-muted-foreground">Checking…</span>}
      detail={detail}
      action={
        <div className="flex items-center gap-1">
          {kind === "claude-code" && status?.state === "ready" && <SignOut onSignedOut={checks.reset} />}
          <Button variant="raised" size="sm" disabled={checks.running} onClick={testAgain}>
            {checks.running ? "Testing…" : "Test again"}
          </Button>
        </div>
      }
    >
      {problem?.fix && "action" in problem.fix && <SignIn command={problem.fix.command} onSignedIn={() => void testAgain()} tryAgain={null} />}
      {checks.ticks && (
        <div className="border-t border-border/50 pt-3">
          <CheckList
            ticks={checks.ticks}
            onTryAgain={async (step) => {
              await checks.retry(step);
              await refresh();
            }}
          />
        </div>
      )}
    </SettingsStatus>
  );
}

/** The same choice and ticks as the welcome page, in a dialog. The helper saves the choice when every tick passes. */
function ChooseProvider({ label, primary }: { label: string; primary?: boolean }) {
  const router = useRouter();
  const { refresh } = useProviderStatus();
  return (
    <AppDialog
      wide
      trigger={
        <Button variant={primary ? "default" : "raised"} size="sm">
          {label}
        </Button>
      }
      onOpenChange={(open) => {
        if (open) return;
        void refresh();
        router.refresh();
      }}
    >
      {(close) => (
        <ProviderSetup>
          {(body, { passed }) => (
            <>
              <DialogSheet>
                <DialogHeading title="Choose how Kinemate talks to the AI" description="Kinemate checks that it works before it saves your choice." />
                <DialogBody>{body}</DialogBody>
              </DialogSheet>
              <DialogFooter>
                <DialogClose render={<Button type="button" variant="raised" />}>Cancel</DialogClose>
                <Button disabled={!passed} onClick={close}>
                  Done
                </Button>
              </DialogFooter>
            </>
          )}
        </ProviderSetup>
      )}
    </AppDialog>
  );
}

/** Removes the key from the keychain, after asking. The AI then goes back to not chosen. */
function RemoveKey() {
  return (
    <AskFirst
      label="Remove key"
      title="Remove your API key?"
      description="Kinemate deletes it from this computer's keychain."
      warning="The AI stops working until you set it up again."
      done="API key removed"
      atEdge
      run={() => api.delete("provider/key")}
    />
  );
}

/**
 * Signs Claude Code out, after asking. Kinemate uses your own Claude Code login, so this signs it
 * out on the whole computer. Afterwards the status offers Sign in again.
 */
function SignOut({ onSignedOut }: { onSignedOut: () => void }) {
  return (
    <AskFirst
      label="Sign out"
      title="Sign out of Claude Code?"
      description="Kinemate runs claude auth logout in your own Claude Code."
      warning="This signs Claude Code out on this computer, including in your terminal and other apps. You can sign in again any time."
      done="Signed out of Claude Code"
      run={async () => {
        const check = await api.post("provider/sign-out", CheckResult, {});
        if (!check.ok && check.problem !== "signed-out") throw new Error(check.message);
        onSignedOut();
      }}
    />
  );
}

/** A quiet button that asks first in a dialog, then runs `run`. Its red button confirms. */
function AskFirst({ label, title, description, warning, done, run, atEdge }: { label: string; title: string; description: string; warning: string; done: string; run: () => Promise<unknown>; atEdge?: boolean }) {
  const router = useRouter();
  const { refresh } = useProviderStatus();
  const action = useAction();
  return (
    <AppDialog
      trigger={
        <Button variant="quiet" size="sm" className={cn("hover:text-bad aria-expanded:text-bad", atEdge && "-my-1 -mr-2.5")}>
          {label}
        </Button>
      }
    >
      {(close) => (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            action.run(async () => {
              await run();
              await refresh();
              return () => {
                close();
                toast.success(done);
                router.refresh();
              };
            });
          }}
        >
          <DialogSheet>
            <DialogHeading title={title} description={description} />
            <DialogBody>
              <p className="text-sm">{warning}</p>
              <ErrorNote>{action.error}</ErrorNote>
            </DialogBody>
          </DialogSheet>
          <FormFooter submitLabel={label} disabled={action.pending} destructive />
        </form>
      )}
    </AppDialog>
  );
}
