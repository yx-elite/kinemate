"use client";

import { t } from "@kinemate/words";
import { ErrorNote } from "@/components/error-note";
import { notSaved, useSentChoices } from "@/components/saved-choices";
import { SettingsCard, SettingsRow } from "@/components/settings/settings-card";
import { Switch } from "@/components/ui/switch";

/**
 * Settings › AI: whether Kinora asks before it changes the motion. On, each change shows as a card in
 * the chat, with a preview on the timeline, and waits for Accept. Off, it goes in at once, as a line
 * with Undo. Saved at once; a failed save puts it back.
 */
export function KinoraChanges({ saved }: { saved: boolean }) {
  const { choices, choose, errors } = useSentChoices({ askBeforeChange: saved });
  const ask = choices.askBeforeChange;
  return (
    <SettingsCard title={t("settings.ai.changes.title")} description={t("settings.ai.changes.about")}>
      <SettingsRow
        label={t("settings.ai.changes.ask")}
        description={t(ask ? "settings.ai.changes.asks" : "settings.ai.changes.atOnce")}
        action={<Switch label={t("settings.ai.changes.ask")} checked={ask} onChange={(on) => choose({ askBeforeChange: on })} />}
      >
        <ErrorNote>{notSaved(errors.askBeforeChange)}</ErrorNote>
      </SettingsRow>
    </SettingsCard>
  );
}
