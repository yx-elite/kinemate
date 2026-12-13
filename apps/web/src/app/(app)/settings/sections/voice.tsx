import { KinemateError, tryLoadSettings } from "@kinemate/workspace";
import { SettingsProblem } from "@/components/settings/settings-card";
import { VoiceSettings } from "@/components/voice/voice-settings";
import { speechState } from "@/server/speech";

/** Settings › Voice: the page is sent with the models and your choices, so nothing jumps as it loads. */
export async function VoiceSection() {
  // A broken settings file is explained, as on every settings page, instead of failing the page.
  const settings = await tryLoadSettings();
  if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
  return <VoiceSettings initial={await speechState()} />;
}
