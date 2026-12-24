import { t } from "@kinemate/words";
import type { LocalCopies } from "@kinemate/workspace";
import { ClearRow } from "@/components/settings/clear-row";
import { fileSize } from "@/lib/file-size";

/** How much disk this computer's local copies use, and a quiet action to clear them. */
export function LocalCopiesRow({ copies }: { copies: LocalCopies }) {
  return (
    <ClearRow
      label={t("settings.workspaces.copies.name")}
      description={t("settings.workspaces.copies.about")}
      action={t("settings.workspaces.copies.clear")}
      ask={t("settings.workspaces.copies.ask")}
      warning={t("settings.workspaces.copies.warning")}
      route="local-copies"
      cleared={t("settings.workspaces.copies.cleared")}
      empty={copies.bytes === 0}
    >
      <p>{copies.bytes === 0 ? t("settings.workspaces.copies.empty") : `${t("settings.workspaces.copies.files", { count: copies.steps })} · ${fileSize(copies.bytes)}`}</p>
      <code className="pane max-w-full px-2.5 py-1.5 font-mono text-[13px] break-all">{copies.folder}</code>
    </ClearRow>
  );
}
