import { t } from "@kinemate/words";
import { defaultFolder, KinemateError, localCopies, tryLoadSettings } from "@kinemate/workspace";
import { ClearRecent } from "@/components/settings/clear-recent";
import { DefaultFolder } from "@/components/settings/default-folder";
import { LocalCopiesRow } from "@/components/settings/local-copies";
import { SettingsCard, SettingsProblem } from "@/components/settings/settings-card";

/** Settings › Workspaces: where new workspaces go, the recent list, and the local copies. */
export async function WorkspacesSection() {
  const settings = await tryLoadSettings();
  if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
  const [folder, copies] = await Promise.all([defaultFolder(), localCopies()]);
  return (
    <div className="flex flex-col gap-stack">
      <SettingsCard title={t("settings.workspaces.folders.title")} description={t("settings.workspaces.folders.about")}>
        <DefaultFolder folder={folder} chosen={settings.defaultFolder === folder} />
        <ClearRecent count={settings.recentWorkspaces.length} />
      </SettingsCard>
      <SettingsCard title={t("settings.workspaces.computer.title")} description={t("settings.workspaces.computer.about")}>
        <LocalCopiesRow copies={copies} />
      </SettingsCard>
    </div>
  );
}
