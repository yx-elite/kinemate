import { t } from "@kinemate/words";
import { ClearRow } from "@/components/settings/clear-row";

/** Empties the recent list. The workspace folders stay where they are. */
export function ClearRecent({ count }: { count: number }) {
  return (
    <ClearRow
      label={t("settings.workspaces.recent.name")}
      description={t("settings.workspaces.recent.about")}
      action={t("settings.workspaces.recent.clear")}
      ask={t("settings.workspaces.recent.ask")}
      warning={t("settings.workspaces.recent.warning")}
      route="workspaces/recent"
      cleared={t("settings.workspaces.recent.cleared")}
      empty={count === 0}
    >
      <p>{count === 0 ? t("settings.workspaces.recent.empty") : t("settings.workspaces.recent.count", { count })}</p>
    </ClearRow>
  );
}
