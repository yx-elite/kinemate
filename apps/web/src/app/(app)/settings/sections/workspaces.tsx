import { defaultFolder, KinemateError, tryLoadSettings } from "@kinemate/workspace";
import { ClearRecent } from "@/components/settings/clear-recent";
import { DefaultFolder } from "@/components/settings/default-folder";
import { SettingsCard, SettingsProblem } from "@/components/settings/settings-card";

/** Settings › Workspaces: where new workspaces go, and the recent list. */
export async function WorkspacesSection() {
  const settings = await tryLoadSettings();
  if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
  const folder = await defaultFolder();
  return (
    <SettingsCard title="Folders & recent" description="Where new workspaces start and how Kinemate remembers them.">
      <DefaultFolder folder={folder} chosen={settings.defaultFolder === folder} />
      <ClearRecent count={settings.recentWorkspaces.length} />
    </SettingsCard>
  );
}
