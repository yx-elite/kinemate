import type { ReactNode } from "react";

/** The top line of a card: its title on the left, its buttons on the right, a thin line under. */
export function CardHeader({ title, id, actions }: { title: ReactNode; id?: string; actions?: ReactNode }) {
  return (
    <div className="flex min-h-band flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-card py-2.5">
      <h2 id={id} className="text-sm font-semibold">
        {title}
      </h2>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
