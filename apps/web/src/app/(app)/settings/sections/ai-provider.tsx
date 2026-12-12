import { KinemateError, tryLoadSettings } from "@kinemate/workspace";
import { AiSettings } from "@/components/provider/ai-settings";
import { SettingsProblem } from "@/components/settings/settings-card";
import { SkillsCard } from "@/components/settings/skills-card";

/** Settings › AI: how Kinemate talks to the AI, and the skills kept on this computer. */
export async function AiProviderSection() {
  const settings = await tryLoadSettings();
  if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
  return (
    <div className="flex flex-col gap-stack">
      <AiSettings provider={settings.provider} />
      <SkillsCard skills={settings.skills} />
    </div>
  );
}
