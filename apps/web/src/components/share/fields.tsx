import type { ReactNode } from "react";

/** One setting: its name, and its control on a line that every row shares. 40 px, with a control of 32 px or less. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid h-10 grid-cols-[6.5rem_minmax(0,1fr)] items-center text-[13px]">
      <span className="font-medium whitespace-nowrap">{label}</span>
      <div className="flex min-w-0 items-center">{children}</div>
    </div>
  );
}
