"use client";

import { t } from "@kinemate/words";
import { ErrorNote } from "@/components/error-note";
import { notSaved, useSavedChoices } from "@/components/saved-choices";
import { Switch } from "@/components/ui/switch";

export function SeeThroughSwitch() {
  const { choices, choose, errors } = useSavedChoices();
  return (
    <div className="flex flex-col items-end gap-2">
      <Switch label={t("settings.appearance.seeThrough.name")} checked={choices.seeThrough} onChange={(on) => choose({ seeThrough: on })} />
      <ErrorNote>{notSaved(errors.seeThrough)}</ErrorNote>
    </div>
  );
}
