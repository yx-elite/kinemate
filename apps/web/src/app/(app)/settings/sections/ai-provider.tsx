import { KinemateError, tryLoadSettings, usageSummary } from "@kinemate/workspace";
import { AiSettings } from "@/components/provider/ai-settings";
import { SettingsProblem } from "@/components/settings/settings-card";
import { SkillsCard } from "@/components/settings/skills-card";
import { AccountLimits } from "@/components/settings/account-limits";
import { KinoraChanges } from "@/components/settings/kinora-changes";
import { hasPlanLimit } from "@/server/usage-account";

/** Settings › AI: how Kinemate talks to the AI, who pays for it and how much is left, whether Kinora asks before it changes the motion, and the skills kept here. */
export async function AiProviderSection() {
  const settings = await tryLoadSettings();
  if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
  return (
    <div className="flex flex-col gap-stack">
      <AiSettings provider={settings.provider} />
      {settings.provider && (
        <AccountLimits
          provider={settings.provider}
          usuallyOnPlan={hasPlanLimit(settings.provider.kind)}
          summary={await usageSummary(new Date(), settings.provider.kind)}
          spendingLimitUsd={settings.spendingLimitUsd}
          spendingLimitOn={settings.spendingLimitOn}
        />
      )}
      <KinoraChanges saved={settings.askBeforeChange} />
      <SkillsCard skills={settings.skills} />
    </div>
  );
}
