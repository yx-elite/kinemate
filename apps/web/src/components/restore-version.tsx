"use client";

import { RestoreResult, shownName, type Version } from "@kinemate/schema";
import { dateText, t } from "@kinemate/words";
import { toast } from "sonner";
import { AppDialog, DialogHeading, FormFooter } from "@/components/app-dialog";
import { useBuilder } from "@/components/builder-state";
import { ErrorNote } from "@/components/error-note";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { editsLanded } from "@/hooks/use-lands-before-version";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { versionsChanged } from "@/lib/module-signals";
import { windowId } from "@/lib/window-id";

/** "saved by Engineer A, 12 Dec 2026": who saved a version and on which day, inside a sentence. */
export const savedBy = (version: Version) => t("versions.savedBy", { person: shownName(version.savedBy), date: dateText(version.savedAt, { dateStyle: "medium" }) });

/** What a restore did, for its toast: both versions by name, the one brought back and the one that keeps the work from before. */
const restoredWords = ({ before, restored }: RestoreResult) => t(before.kind === "saved" ? "versions.restore.doneSaved" : "versions.restore.doneKept", { version: restored.id, before: before.version.id });

/**
 * The dialog that asks before a version is brought back, opened by `open`. It says what happens in
 * plain words: the work of now is saved as a version first, so nothing is lost. `onRestored` runs
 * once it is done and the dialog closed, to show the module as it is now.
 */
export function RestoreDialog({ version, open, onOpenChange, onRestored }: { version: Version; open: boolean; onOpenChange: (open: boolean) => void; onRestored: () => void }) {
  return (
    <AppDialog open={open} onOpenChange={onOpenChange}>
      {(close) => <RestoreForm version={version} close={close} onRestored={onRestored} />}
    </AppDialog>
  );
}

function RestoreForm({ version, close, onRestored }: { version: Version; close: () => void; onRestored: () => void }) {
  const { module } = useBuilder();
  const action = useAction();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        action.run(async () => {
          // Every edit made before Restore goes into the version that keeps the work, also one still on its way.
          await editsLanded();
          // A restore that failed half way may still have saved the work first: the list shows it either way.
          const result = await api.post(moduleApi(module.workspaceId, module.moduleId, `versions/${version.id}/restore`), RestoreResult, { window: windowId() }).finally(versionsChanged);
          return () => {
            close();
            toast.success(restoredWords(result));
            onRestored();
          };
        });
      }}
    >
      <DialogSheet>
        <DialogHeading title={t("versions.restore.title", { version: version.id })} description={[version.note, savedBy(version)].filter(Boolean).join(" · ")} />
        <DialogBody>
          {/* True either way: the helper saves nothing when the newest version already holds the work, and only it knows the next number. */}
          <div className="grid gap-2 text-sm text-pretty">
            <p>{t("versions.restore.savesFirst")}</p>
            <p>{t("versions.restore.then", { version: version.id, revision: version.revision })}</p>
          </div>
          <ErrorNote>{action.error}</ErrorNote>
        </DialogBody>
      </DialogSheet>
      <FormFooter submitLabel={t("versions.restore.one", { version: version.id })} disabled={action.pending} />
    </form>
  );
}
