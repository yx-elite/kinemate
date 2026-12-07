import type { ReactNode } from "react";
import { SectionCard } from "@/components/section-card";

/** A titled tray of label and value rows inside an elevated sheet, split by thin lines. */
export function SettingsCard({ title, description, actions, children }: { title?: ReactNode; description?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <SectionCard title={title} description={description} actions={actions}>
      <dl className="divide-y divide-border/50">{children}</dl>
    </SectionCard>
  );
}

export function SettingsRow({ label, description, children }: { label: string; description?: string; children: ReactNode }) {
  return (
    <div className="grid min-h-band items-center gap-2 px-4 py-3.5 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-6">
      <div className="flex flex-col gap-0.5">
        <dt className="text-sm font-medium text-foreground">{label}</dt>
        {description && <p className="text-[13px] text-muted-foreground">{description}</p>}
      </div>
      <dd className="min-w-0 text-sm break-words">{children}</dd>
    </div>
  );
}

/** A setting's value with its button on the right. The button drops under the text when the row is narrow. */
export function SettingsValue({ action, children }: { action: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">{children}</div>
      {action}
    </div>
  );
}

/** Shown when the settings file can't be read, so the person knows which file to fix. */
export function SettingsProblem({ message }: { message: string }) {
  return (
    <div role="alert" className="card flex flex-col gap-1 p-card text-sm">
      <p className="font-medium text-bad">Kinemate cannot read your settings file.</p>
      <p className="break-words text-muted-foreground">{message}</p>
      <p className="text-muted-foreground">Fix the file, or delete it to start again with the default settings.</p>
    </div>
  );
}
