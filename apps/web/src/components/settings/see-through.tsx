"use client";

import { ErrorNote } from "@/components/error-note";
import { useSavedChoices } from "@/components/saved-choices";
import { Switch } from "@/components/ui/switch";

export function SeeThroughSwitch() {
  const { choices, choose, error } = useSavedChoices();
  return (
    <div className="flex flex-col items-end gap-2">
      <Switch label="See-through" checked={choices.seeThrough} onChange={(on) => choose({ seeThrough: on })} />
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
