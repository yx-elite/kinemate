import type { ReactNode } from "react";

/** A card of label and value rows, split by thin lines. */
export function SettingsCard({ children }: { children: ReactNode }) {
  return <dl className="card divide-y overflow-hidden">{children}</dl>;
}

export function SettingsRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-band items-center gap-2 px-card py-3 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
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
