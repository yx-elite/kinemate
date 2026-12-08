"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { ProviderKind } from "@kinemate/schema";
import { useId, type Ref } from "react";
import { ErrorNote } from "@/components/error-note";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const CHOICES: { value: ProviderKind; title: string; text: string; recommended?: boolean }[] = [
  {
    value: "claude-code",
    title: "Use Claude Code",
    text: "Runs Claude Code on this computer, with your own sign-in and plan.",
    recommended: true,
  },
  {
    value: "api-key",
    title: "Use an API key",
    text: "Pay for what you use, with your own Anthropic API key. It is kept in this computer's keychain.",
  },
];

/** The two ways to talk to the AI, as one choice of two. The arrow keys move the choice. */
export function ProviderChoice({ value, onChange }: { value: ProviderKind | null; onChange: (kind: ProviderKind) => void }) {
  return (
    <RadioGroup aria-label="How Kinemate talks to the AI" value={value} onValueChange={(next) => onChange(next as ProviderKind)} className="grid gap-3 sm:grid-cols-2">
      {CHOICES.map((choice) => (
        <Radio.Root
          key={choice.value}
          value={choice.value}
          className="pane focus-ring flex cursor-pointer items-start gap-3 p-4 text-left transition-colors select-none hover:bg-muted/40 data-checked:border-foreground/30 data-checked:bg-muted/35 dark:data-checked:border-lime/45"
          aria-labelledby={`${choice.value}-title`}
          aria-describedby={`${choice.value}-text`}
        >
          <span className="mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full border-[1.5px] border-muted-foreground/50 transition-colors in-data-checked:border-primary in-data-checked:bg-primary">
            <Radio.Indicator className="size-1.5 rounded-full bg-primary-foreground" />
          </span>
          <span className="flex min-w-0 flex-col gap-1">
            <span className="flex flex-wrap items-center gap-2">
              <span id={`${choice.value}-title`} className="text-sm leading-5 font-semibold text-foreground">
                {choice.title}
              </span>
              {choice.recommended && <Tag>Recommended</Tag>}
            </span>
            <span id={`${choice.value}-text`} className="text-[13px] leading-5 text-muted-foreground">
              {choice.text}
            </span>
          </span>
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}

/**
 * The API key field. The key must start with sk-ant-, which is checked here before anything is
 * sent. The key is only sent to run the ticks.
 */
export function ApiKeyField({
  value,
  onChange,
  onSubmit,
  error,
  busy,
  inputRef,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  error?: string;
  busy: boolean;
  inputRef?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className="flex flex-col gap-0.5">
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          Your API key
        </label>
        <p id={`${id}-hint`} className="text-[13px] leading-5 text-muted-foreground">
          Kinemate keeps it in this computer&apos;s keychain, never in a file.
        </p>
      </div>
      <div className="flex gap-2">
        <Input
          id={id}
          ref={inputRef}
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="sk-ant-…"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-hint`}
          className="h-9 font-mono"
        />
        <Button type="submit" variant="raised" size="lg" disabled={busy || !value.trim()}>
          Check key
        </Button>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </form>
  );
}

/** The first check, done on the screen: an Anthropic API key starts with sk-ant-. */
export function keyProblem(key: string): string | undefined {
  return key.trim().startsWith("sk-ant-") ? undefined : "This isn't an Anthropic API key. It starts with sk-ant-.";
}
