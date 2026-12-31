"use client";

import { SaveResult, type UpdateAnswers, type UpdatePreview, type VersionList } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Check, Save } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { toast } from "sonner";
import { AppDialog } from "@/components/app-dialog";
import { useBuilder } from "@/components/builder-state";
import { SavesFirstForm } from "@/components/saves-first-form";
import { useVersions } from "@/components/workspace/saved-versions";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { moduleChanged } from "@/lib/module-signals";
import { windowId } from "@/lib/window-id";
import { CheckBadge } from "./changes-panel";
import { type Answer, answerText, type Before, type itemsOf } from "./compare-words";

type Props = {
  from: string;
  to: string;
  fileName: string;
  before: Before;
  preview: UpdatePreview;
  items: ReturnType<typeof itemsOf>;
  answers: UpdateAnswers;
  answerOf: (question: UpdatePreview["questions"][number]) => Answer;
  /** Runs once the module is on the newer file, to show it so. */
  onDone: () => void;
};

/** Asks before the module changes files, opened by `trigger`: what is saved first, what is kept, and each answer once more. */
export function UpdateDialog({ trigger, ...props }: Props & { trigger: ReactElement }) {
  return (
    <AppDialog trigger={trigger} size="form">
      {(close) => <UpdateForm {...props} close={close} />}
    </AppDialog>
  );
}

function UpdateForm({ from, to, fileName, before, preview, items, answers, answerOf, onDone, close }: Props & { close: () => void }) {
  const { module } = useBuilder();
  const [versions] = useVersions(module.workspaceId, module.moduleId);
  const change = async () => {
    const result = await api.post(moduleApi(module.workspaceId, module.moduleId, `revisions/${to}/update`), SaveResult, { window: windowId(), answers }).finally(moduleChanged);
    return () => {
      toast.success(t("compare.dialog.done", { revision: to, version: result.version.id }));
      onDone();
    };
  };
  return (
    <SavesFirstForm title={t("compare.update", { revision: to })} description={fileName} submitLabel={t("compare.update", { revision: to })} note={t("compare.dialog.foot", { revision: from })} guide="update-confirm" change={change} close={close}>
      <div className="flex min-w-0 flex-col gap-5">
        <Part title={t("compare.dialog.first")}>
          {/* The newest version may hold this very work already: then no other is saved. */}
          <Line icon={<Save size={15} />} aside={versions && t(versions.live ? "compare.dialog.holds" : "compare.dialog.note", { revision: to })}>
            {versions ? t("compare.dialog.version", { version: versions.live ?? nextVersion(versions) }) : t("compare.dialog.note", { revision: to })}
          </Line>
        </Part>
        <Part title={t("compare.dialog.kept")}>
          <Line icon={<Check size={15} />}>{t("compare.dialog.keptOf", { kept: preview.carried, all: preview.things })}</Line>
        </Part>
        {preview.draft && <p className="text-sm text-pretty">{t("versions.restore.draft")}</p>}
        {items.questions.length > 0 && (
          <Part title={t("compare.dialog.answers")}>
            {items.questions.map(({ key, at, title, question }) => (
              <Line key={key} icon={<CheckBadge n={at} on={false} />} aside={answerText(question, answerOf(question), before)}>
                {title}
              </Line>
            ))}
          </Part>
        )}
      </div>
    </SavesFirstForm>
  );
}

/** The number the next version gets: one after the newest. */
const nextVersion = ({ versions, broken }: VersionList) => `v${String(Math.max(0, ...[...versions, ...broken].map(({ id }) => Number(id.slice(1)))) + 1).padStart(3, "0")}`;

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <h3 className="text-xs text-muted-foreground">{title}</h3>
      <ul className="flex flex-col gap-2.5">{children}</ul>
    </section>
  );
}

function Line({ icon, aside, children }: { icon: ReactNode; aside?: string; children: string }) {
  return (
    <li className="grid grid-cols-[16px_minmax(0,max-content)_minmax(96px,1fr)] items-baseline gap-x-2.5 text-sm">
      <span aria-hidden className="grid h-5 place-items-center self-start">
        {icon}
      </span>
      <span data-says={children} className="truncate font-medium">
        {children}
      </span>
      {aside && (
        <span className="pl-2 text-right text-balance text-muted-foreground tabular-nums">{aside}</span>
      )}
    </li>
  );
}
