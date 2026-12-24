"use client";

import type { Skill } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useRouter } from "next/navigation";
import { DeleteButton } from "@/components/delete-button";
import { SettingsCard, SettingsRow } from "@/components/settings/settings-card";
import { api } from "@/lib/api";

/** Settings › AI: the hints you kept as skills, each with a way to delete it. */
export function SkillsCard({ skills }: { skills: readonly Skill[] }) {
  const router = useRouter();
  return (
    <SettingsCard title={t("settings.ai.skills.title")} description={t("settings.ai.skills.about")}>
      {skills.length === 0 && (
        <SettingsRow label={t("settings.ai.skills.none")} description={t("settings.ai.skills.noneAbout")} />
      )}
      {skills.map((skill) => (
        <SettingsRow
          key={skill.name}
          label={`/${skill.name}`}
          action={
            <DeleteButton
              label={t("settings.ai.skills.delete", { skill: skill.name })}
              className="-my-1 -mr-1.5"
              title={t("settings.ai.skills.ask", { skill: skill.name })}
              description={t("settings.ai.skills.deleteAbout")}
              onDelete={() => api.delete("skills", { name: skill.name })}
              done={t("settings.ai.skills.deleted")}
              onDone={router.refresh}
            >
              {skill.hint}
            </DeleteButton>
          }
        >
          <p className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">{skill.hint}</p>
        </SettingsRow>
      ))}
    </SettingsCard>
  );
}
