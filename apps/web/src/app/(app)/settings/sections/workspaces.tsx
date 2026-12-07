import { defaultFolder, KinemateError, tryLoadSettings } from "@kinemate/workspace";
import { ClearRecent } from "@/components/settings/clear-recent";
import { DefaultFolder } from "@/components/settings/default-folder";
import { SettingsCard, SettingsProblem, SettingsRow } from "@/components/settings/settings-card";

/** Settings › Workspaces: where new workspaces go, and the recent list. */
export async function WorkspacesSection() {
  const settings = await tryLoadSettings();
  if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
  const folder = await defaultFolder();
  return (
    <SettingsCard>
      <SettingsRow label="Default folder">
        <DefaultFolder folder={folder} chosen={settings.defaultFolder === folder} />
      </SettingsRow>
      <SettingsRow label="Recent list">
        <ClearRecent count={settings.recentWorkspaces.length} />
      </SettingsRow>
    </SettingsCard>
  );
}
