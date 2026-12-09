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
      <SettingsCard title="Folders & recent" description="Where new workspaces start and how Kinemate remembers them.">
        <DefaultFolder folder={folder} chosen={settings.defaultFolder === folder} />
        <ClearRecent count={settings.recentWorkspaces.length} />
      </SettingsCard>
      <SettingsCard title="This computer" description="Files only this computer uses. Teammates never see them.">
        <LocalCopiesRow copies={copies} />
      </SettingsCard>
    </div>
  );
}
