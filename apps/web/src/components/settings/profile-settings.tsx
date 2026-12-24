"use client";

import { AppSettings, type Profile } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ErrorNote } from "@/components/error-note";
import { ProfileFields, useProfileDraft } from "@/components/profile-fields";
import { SectionCard } from "@/components/section-card";
import { Button } from "@/components/ui/button";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";

/** Your name and face. They show from your next build or save. */
export function ProfileSettings({ user, profile }: { user: string; profile?: Profile }) {
  const router = useRouter();
  const draft = useProfileDraft(user, profile);
  const save = useAction();
  return (
    <SectionCard title={t("settings.profile.title")} description={t("settings.profile.seen")}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.run(async () => {
            await api.post("settings", AppSettings, { profile: draft.profile });
            return () => {
              toast.success(t("settings.profile.saved"));
              router.refresh();
            };
          });
        }}
      >
        <div className="p-4">
          <ProfileFields draft={draft} />
        </div>
        <div className="flex items-center justify-end gap-3 border-t border-border/50 px-4 py-3">
          <ErrorNote>{save.error}</ErrorNote>
          <Button type="submit" disabled={!draft.changed || save.pending}>
            {t("common.save")}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
