"use client";

import type { Skill } from "@kinemate/schema";
import { useRouter } from "next/navigation";
import { DeleteButton } from "@/components/delete-button";
import { SettingsCard, SettingsRow } from "@/components/settings/settings-card";
import { AGENT } from "@/lib/agent";
import { api } from "@/lib/api";

/** Settings › AI: the hints you kept as skills, each with a way to delete it. */
export function SkillsCard({ skills }: { skills: readonly Skill[] }) {
  const router = useRouter();
  return (
    <SettingsCard title="Skills" description={`Hints you kept to ask ${AGENT} again. Type / in the chat to use one.`}>
      {skills.length === 0 && (
        <SettingsRow label="No skills yet" description={`When you ask ${AGENT} the same thing three times in a week, it offers to keep it as a skill.`} />
      )}
      {skills.map((skill) => (
        <SettingsRow
          key={skill.name}
          label={`/${skill.name}`}
          action={
            <DeleteButton
              label={`Delete /${skill.name}`}
              className="-my-1 -mr-1.5"
              title={`Delete /${skill.name}?`}
              description="It leaves the / list. Your chats stay as they are."
              onDelete={() => api.delete("skills", { name: skill.name })}
              done="Skill deleted"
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
