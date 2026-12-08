import { currentPerson, KinemateError, tryLoadSettings } from "@kinemate/workspace";
import { ProfileSettings } from "@/components/settings/profile-settings";
import { SettingsProblem } from "@/components/settings/settings-card";

/** Settings › Profile: your display name and picture. */
export async function ProfileSection() {
  const settings = await tryLoadSettings();
  if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
  return <ProfileSettings user={currentPerson().user} profile={settings.profile} />;
}
