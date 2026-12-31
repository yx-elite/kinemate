"use client";

import type { NewerModule, Version } from "@kinemate/schema";
import { t } from "@kinemate/words";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { hiddenText, useBuilder } from "@/components/builder-state";
import { RestoreDialog } from "@/components/restore-version";
import { useVersionKeys } from "@/components/save-version";
import { Button, buttonVariants } from "@/components/ui/button";
import { UpdateButton } from "@/components/update-button";
import { STAGE_NOTE } from "./stage-card";

/**
 * The note on the 3D stage while it shows something else than the module as it is now. The switch
 * beside the module's name says what that is, so the note only says what follows from it (`lead`,
 * then `more`, which a phone has no room for), and leads back to `now`, the same page of the module
 * as it is now. `children` are buttons before that one.
 */
function ViewingNote({ label, lead, more, now, children }: { label: string; lead: string; more: string; now?: string; children?: ReactNode }) {
  return (
    <div role="status" aria-label={label} className={STAGE_NOTE}>
      <p className="min-w-0 truncate">
        <span className="font-semibold">{lead}</span>
        <span className="max-md:hidden"> · {more}</span>
      </p>
      <div className="flex shrink-0 items-center gap-[3px]">
        {children}
        {now && (
          <Link href={now} className={buttonVariants({ variant: "raised", size: "sm" })}>
            <span>{t("model.viewing.back")}</span>
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * The note while the stage shows a saved version: nothing can be changed. The builder can bring the
 * version back from here, unless the module is just like it now (`same`): that would change nothing.
 */
export function ViewingBanner({ version, now, same }: { version: Version; now: string; same: boolean }) {
  const router = useRouter();
  const { canEdit } = useBuilder();
  const [restoring, setRestoring] = useState(false);
  // The version keys save the module as it is now, which isn't what the stage shows.
  useVersionKeys(() => toast(t("model.viewing.backToSave"), { id: "viewing" }));
  return (
    <ViewingNote label={t("model.viewing.version", { version: version.id })} lead={t("model.viewing.readOnly")} more={t(same ? "model.viewing.versionSame" : "model.viewing.versionAbout")} now={now}>
      {canEdit && !same && (
        <Button variant="raised" size="sm" onClick={() => setRestoring(true)}>
          {t("versions.restore.action")}
        </Button>
      )}
      <RestoreDialog
        version={version}
        open={restoring}
        onOpenChange={setRestoring}
        onRestored={() => {
          // What was restored is the module as it is now, so the stage shows that, and can change it.
          router.push(now);
          router.refresh();
        }}
      />
    </ViewingNote>
  );
}

/**
 * The note while the stage shows another STEP file than the one the module is on, with the module's
 * own look, placement and motion. It only plays: a change here would change the module.
 */
export function OtherFileNote({ revision, now }: { revision: string; now: string }) {
  return <ViewingNote label={t("model.viewing.file", { revision })} lead={t("model.viewing.readOnly")} more={t("model.viewing.fileAbout")} now={now} />;
}

/**
 * The note while a newer Kinemate saved the module: this one shows what it can read, and changes nothing.
 * What it can't show comes first, also on a phone: a machine that stands still may move in truth. `found` is what
 * the page itself read, until the lock says more.
 */
export function NewerNote({ found }: { found?: NewerModule }) {
  const { view } = useBuilder();
  return (
    <ViewingNote label={t("builder.newer.title")} lead={(view?.kind === "newer" ? view.hidden : found && hiddenText(found)) ?? t("builder.newer.chip")} more={t("builder.newer.title")}>
      <UpdateButton />
    </ViewingNote>
  );
}
