"use client";

import { RevisionRow, VersionList } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { AppDialog, DialogHeading } from "@/components/app-dialog";
import { useBuilder } from "@/components/builder-state";
import { ErrorNote } from "@/components/error-note";
import { NoteField, noteProblem, saveVersion } from "@/components/save-version";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogClose, DialogFooter, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { editsLanded } from "@/hooks/use-lands-before-version";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";

type Module = { workspaceId: string; moduleId: string };

/**
 * Whether the module has changes no version keeps: it has a STEP file, and no version is just like
 * it now. Asked fresh each time, because a version may have been saved a moment ago, or elsewhere.
 * Before the first import there is nothing a version could keep. An edit still on its way counts.
 */
async function changesNoVersionKeeps({ workspaceId, moduleId }: Module): Promise<boolean> {
  await editsLanded();
  const [versions, revisions] = await Promise.all([api.get(moduleApi(workspaceId, moduleId, "versions"), VersionList), api.get(moduleApi(workspaceId, moduleId, "revisions"), z.array(RevisionRow))]);
  return revisions.length > 0 && versions.live === null;
}

/**
 * Stop building, which asks first when there are changes no version keeps: save a version and stop,
 * stop without saving, or keep building. With no changes it stops at once. `stop` starts it,
 * `checking` is true while it looks for changes, and `dialog` goes anywhere on the page that stays
 * while the lock changes hands.
 */
export function useStopAsks(): { stop: () => void; checking: boolean; dialog: ReactNode } {
  const { module, act } = useBuilder();
  const [checking, setChecking] = useState(false);
  const [asking, setAsking] = useState(false);
  // Whether the dialog is still open, for a save that answers after a Cancel.
  const open = useRef(false);
  const ask = (on: boolean) => {
    open.current = on;
    setAsking(on);
  };

  async function stop() {
    if (checking) return;
    setChecking(true);
    // When the helper can't say, ask: one question too many is better than work no version keeps.
    const changes = await changesNoVersionKeeps(module).catch(() => true);
    setChecking(false);
    if (changes) ask(true);
    else act("stop");
  }

  return {
    stop: () => void stop(),
    checking,
    dialog: (
      <AppDialog open={asking} onOpenChange={ask}>
        {(close) => <StopForm close={close} stillAsked={() => open.current} />}
      </AppDialog>
    ),
  };
}

/**
 * What the dialog asks: an optional note, and three ways on. The title says that both Save and
 * Don't save stop building, so the buttons stay short verbs. Enter saves and stops. A save that
 * fails says why and keeps you building, so no work is left without a version by accident. So does
 * Cancel while the save is on its way: the version is kept, but nothing stops.
 */
function StopForm({ close, stillAsked }: { close: () => void; stillAsked: () => boolean }) {
  const { module, act } = useBuilder();
  const [typed, setTyped] = useState("");
  const action = useAction();
  const note = typed.trim();
  const problem = noteProblem(note);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (problem || action.pending) return;
        action.run(async () => {
          const result = await saveVersion(module, note);
          // The builder's chip says when the stop is done; a stop that fails says so there.
          if (result.kind === "same") toast(t("versions.save.same", { version: result.version.id }));
          else toast.success(t("versions.save.saved", { version: result.version.id }));
          if (!stillAsked()) return;
          return () => {
            close();
            act("stop");
          };
        });
      }}
    >
      <DialogSheet>
        <DialogHeading title={t("builder.stop.title")} description={t("builder.stop.about")} />
        <DialogBody>
          <NoteField typed={typed} onTyped={setTyped} hint={t("builder.stop.hint")} />
          <ErrorNote>{action.error}</ErrorNote>
        </DialogBody>
      </DialogSheet>
      {/* Cancel stands apart on the left: the two on the right both stop building. */}
      <DialogFooter>
        <DialogClose render={<Button type="button" variant="raised" className="sm:mr-auto" />}>{t("common.cancel")}</DialogClose>
        <Button
          type="button"
          variant="raised"
          disabled={action.pending}
          onClick={() => {
            close();
            act("stop");
          }}
        >
          {t("builder.stop.dontSave")}
        </Button>
        <Button type="submit" disabled={action.pending || !!problem}>
          {t("common.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
