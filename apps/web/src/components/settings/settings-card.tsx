import type { ReactNode } from "react";

/** A white card of label and value rows, split by thin lines. */
export function SettingsCard({ children }: { children: ReactNode }) {
  return <dl className="divide-y overflow-hidden rounded-xl border bg-surface">{children}</dl>;
}

export function SettingsRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 px-4 py-3 sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm break-words">{children}</dd>
    </div>
  );
}

/** Shown when the settings file can't be read, so the person knows which file to fix. */
export function SettingsProblem({ message }: { message: string }) {
  return (
    <div role="alert" className="flex flex-col gap-1 rounded-xl border bg-surface p-4 text-sm">
      <p className="font-medium text-bad">Kinemate cannot read your settings file.</p>
      <p className="break-words text-muted-foreground">{message}</p>
      <p className="text-muted-foreground">Fix the file, or delete it to start again with the default settings.</p>
    </div>
  );
}
