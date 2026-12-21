"use client";

import { cn } from "cn";
import { CODE_FONT } from "@/components/code-field";
import type { ProviderEntry, ProviderKind } from "@kinemate/schema";
import { type ComponentProps, useId, useState, type Ref } from "react";
import { ErrorNote } from "@/components/error-note";
import { ProviderMark } from "@/components/provider-mark";
import { Segmented } from "@/components/segmented";
import type { AnimatedIcon } from "@/components/still-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { keyProblem, PROVIDERS, type ProviderId, type ProviderInfo } from "./providers";
import type { Entries } from "./use-providers";

/** An AI's mark as the icon of its tab, in its own colours. A brand's logo stays still when you point at it. */
const TAB_ICONS = Object.fromEntries(
  PROVIDERS.map(({ id }) => {
    function TabIcon({ size, className }: ComponentProps<AnimatedIcon>) {
      return <ProviderMark kind={id} size={size} className={className} />;
    }
    return [id, TabIcon];
  }),
) as Record<ProviderId, AnimatedIcon>;

/** Whether an AI works now: installed, signed in or with a key. */
export const isReady = (entry?: ProviderEntry) => entry?.status.state === "ready";

/**
 * The AI to show before you pick one: the first on the list that works. An AI is passed over only once
 * it answered that it doesn't, so the choice never jumps as slower AIs answer, and never waits for one
 * further down. Undefined while one before it has yet to answer, and null when none works.
 */
export function firstReady(entries: Entries): ProviderId | null | undefined {
  for (const { id } of PROVIDERS) {
    const entry = entries[id];
    if (!entry) return undefined;
    if (isReady(entry)) return id;
  }
  return null;
}

/**
 * Every AI as a tab, each with its mark. One choice of five, so the arrow keys move it. On a phone only the chosen tab shows its name.
 */
export function ProviderTabs({ value, onChange, wide, disabled }: { value: ProviderId | null; onChange: (id: ProviderId) => void; wide?: boolean; disabled?: boolean }) {
  const choices = PROVIDERS.map(({ id, name }) => ({ value: id, label: name, icon: TAB_ICONS[id] }));
  return <Segmented label="AI provider" value={value ?? ("" as ProviderId)} onChange={onChange} choices={choices} wide={wide} narrow disabled={disabled} />;
}

type KeyFieldProps = {
  /** Whose key it is, and how one starts. */
  keyOf: NonNullable<ProviderInfo["key"]>;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  error?: string;
  busy: boolean;
  inputRef?: Ref<HTMLInputElement>;
  /** Leaves out the field's own title and hint, for a settings row that says them already. */
  bare?: boolean;
};

/**
 * The API key field. A key that can't be its maker's is caught on the screen before anything is
 * sent. The key is only sent to run the ticks, and saved once it answered the test question.
 */
export function ApiKeyField({ keyOf, value, onChange, onSubmit, error, busy, inputRef, bare }: KeyFieldProps) {
  const id = useId();
  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {!bare && (
        <div className="flex flex-col gap-0.5">
          <label htmlFor={id} className="text-sm font-medium text-foreground">
            Your API key
          </label>
          <p id={`${id}-hint`} className="text-[13px] leading-5 text-muted-foreground">
            Kinemate keeps it in this computer&apos;s keychain, never in a file.
          </p>
        </div>
      )}
      <div className="flex gap-2">
        <Input
          id={id}
          ref={inputRef}
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={keyOf.starts ? `${keyOf.starts}…` : `Paste your ${keyOf.name}`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={bare ? "Your API key" : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={bare ? undefined : `${id}-hint`}
          className={cn(CODE_FONT, !bare && "h-9")}
        />
        <Button type="submit" variant="raised" size={bare ? "default" : "lg"} disabled={busy || !value.trim()}>
          Check key
        </Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </form>
  );
}

/** The ticks a key field starts and clears: `run` and `reset` of `useProviderChecks`. */
type KeyChecks = { run: (mode: ProviderKind, apiKey?: string, options?: { save?: boolean }) => Promise<boolean>; reset: () => void; running: boolean };

/**
 * What `<ApiKeyField>` needs for one AI's key: the key as typed, its problem, and Check key, which
 * runs the ticks of the way that uses the key. Typing again clears the ticks. `after` runs once they
 * end. A key that passes is kept in the keychain; the way that uses it is saved as the one you use
 * too, unless `save` is false, as on the welcome page, where Continue saves it.
 */
export function useKeyField(keyOf: NonNullable<ProviderInfo["key"]>, checks: KeyChecks, { after, save = true }: { after?: () => void; save?: boolean } = {}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string>();
  return {
    keyOf,
    value,
    error,
    busy: checks.running,
    onChange(next: string) {
      setValue(next);
      setError(undefined);
      checks.reset();
    },
    onSubmit() {
      const problem = keyProblem(value, keyOf);
      setError(problem);
      if (!problem) void checks.run(keyOf.mode, value.trim(), { save }).then(after);
    },
  };
}
