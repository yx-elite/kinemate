import { KinemateError, tryLoadSettings } from "@kinemate/workspace";
import { AiSettings } from "@/components/provider/ai-settings";
import { SettingsProblem } from "@/components/settings/settings-card";

export async function AiProviderSection() {
  const settings = await tryLoadSettings();
  if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
  return <AiSettings provider={settings.provider} />;
}
