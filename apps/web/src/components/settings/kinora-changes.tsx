"use client";

import { AppSettings } from "@kinemate/schema";
import { useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { SettingsCard, SettingsRow } from "@/components/settings/settings-card";
import { Switch } from "@/components/ui/switch";
import { AGENT } from "@/lib/agent";
import { api } from "@/lib/api";

/**
 * Settings › AI: whether Kinora asks before it changes the motion. On, each change shows as a card in
 * the chat, with a preview on the timeline, and waits for Accept. Off, it goes in at once, as a line
 * with Undo. Saved at once; a failed save puts it back.
 */
export function KinoraChanges({ saved }: { saved: boolean }) {
  const [ask, setAsk] = useState(saved);
  const [error, setError] = useState<string>();
  async function save(askBeforeChange: boolean) {
    setAsk(askBeforeChange);
    setError(undefined);
    try {
      await api.post("settings", AppSettings, { askBeforeChange });
    } catch (failure) {
      setAsk(!askBeforeChange);
      setError(`It was not saved. ${(failure as Error).message}`);
    }
  }
  return (
    <SettingsCard title={`${AGENT}’s changes`} description={`What happens when ${AGENT} changes the steps of your cycle.`}>
      <SettingsRow
        label={`Ask before ${AGENT} changes the motion`}
        description={ask ? "Each change waits for your Accept, with a preview on the timeline." : "Changes go in at once. Each one can be undone from the chat."}
        action={<Switch label={`Ask before ${AGENT} changes the motion`} checked={ask} onChange={(on) => void save(on)} />}
      >
        <ErrorNote>{error}</ErrorNote>
      </SettingsRow>
    </SettingsCard>
  );
}
