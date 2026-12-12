import { KinemateError, tryLoadSettings, usageSummary } from "@kinemate/workspace";
import { AiSettings } from "@/components/provider/ai-settings";
import { SettingsProblem } from "@/components/settings/settings-card";
import { SkillsCard } from "@/components/settings/skills-card";
import { UsageCard } from "@/components/settings/usage-card";

/** Settings › AI: how Kinemate talks to the AI, what the runs on this computer used, and the skills kept here. */
export async function AiProviderSection() {
  const settings = await tryLoadSettings();
  if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
  return (
    <div className="flex flex-col gap-stack">
      <AiSettings provider={settings.provider} />
      <UsageCard summary={await usageSummary()} provider={settings.provider} spendingLimitUsd={settings.spendingLimitUsd} />
      <SkillsCard skills={settings.skills} />
    </div>
  );
}
