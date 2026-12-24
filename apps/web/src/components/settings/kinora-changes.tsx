"use client";

import { AppSettings } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { SettingsCard, SettingsRow } from "@/components/settings/settings-card";
import { Switch } from "@/components/ui/switch";
import { useSavedSetting } from "@/hooks/use-saved-setting";
import { api } from "@/lib/api";

/**
 * Settings › AI: whether Kinora asks before it changes the motion. On, each change shows as a card in
 * the chat, with a preview on the timeline, and waits for Accept. Off, it goes in at once, as a line
 * with Undo. Saved at once; a failed save puts it back.
 */
export function KinoraChanges({ saved }: { saved: boolean }) {
  const [choice, setChoice] = useState({ askBeforeChange: saved });
  const { change, error } = useSavedSetting(choice, setChoice, (change) => api.post("settings", AppSettings, change));
  const ask = choice.askBeforeChange;
  return (
    <SettingsCard title={t("settings.ai.changes.title")} description={t("settings.ai.changes.about")}>
      <SettingsRow
        label={t("settings.ai.changes.ask")}
        description={t(ask ? "settings.ai.changes.asks" : "settings.ai.changes.atOnce")}
        action={<Switch label={t("settings.ai.changes.ask")} checked={ask} onChange={(on) => change({ askBeforeChange: on })} />}
      >
        <ErrorNote>{error}</ErrorNote>
      </SettingsRow>
    </SettingsCard>
  );
}
