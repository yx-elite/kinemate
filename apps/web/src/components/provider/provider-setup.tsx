"use client";

import type { ProviderKind } from "@kinemate/schema";
import { Reveal } from "@/components/reveal";
import { type ReactNode, useRef, useState } from "react";
import { CheckList, useProviderChecks } from "./provider-checks";
import { ApiKeyField, keyProblem, ProviderChoice } from "./provider-choice";

/**
 * Choose how Kinemate talks to the AI, then watch the ticks prove it works. Choosing Claude Code
 * starts the ticks at once. The API key way starts them when you check the key. The helper saves
 * the choice when the last tick passes. `children` places the choice and ticks (`body`) and its
 * own buttons, and learns whether every tick has passed.
 */
export function ProviderSetup({ children }: { children: (body: ReactNode, state: { passed: boolean }) => ReactNode }) {
  const [mode, setMode] = useState<ProviderKind | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [keyError, setKeyError] = useState<string>();
  const keyInput = useRef<HTMLInputElement>(null);
  const checks = useProviderChecks();

  function choose(next: ProviderKind) {
    setMode(next);
    checks.reset();
    if (next === "claude-code") void checks.run("claude-code");
    else requestAnimationFrame(() => keyInput.current?.focus());
  }

  function checkKey() {
    const problem = keyProblem(apiKey);
    setKeyError(problem);
    if (!problem) void checks.run("api-key", apiKey.trim());
  }

  const body = (
    <div className="flex flex-col">
      <ProviderChoice value={mode} onChange={choose} />
      {/* Each part below carries its own space above, so the space grows and shrinks with it. */}
      <Reveal show={mode === "api-key"} className="-m-1 p-1">
        <div className="mt-4 border-t border-border/50 pt-4">
          <ApiKeyField
            value={apiKey}
            onChange={(next) => {
              setApiKey(next);
              setKeyError(undefined);
              checks.reset();
            }}
            onSubmit={checkKey}
            error={keyError}
            busy={checks.running}
            inputRef={keyInput}
          />
        </div>
      </Reveal>
      <Reveal show={!!checks.ticks}>
        {checks.ticks && (
          <div className="pane mt-4 px-4 py-1.5">
            <CheckList ticks={checks.ticks} onTryAgain={(step) => void checks.retry(step)} />
          </div>
        )}
      </Reveal>
    </div>
  );
  return children(body, { passed: checks.passed });
}
