import { cn } from "cn";
import type { ReactNode } from "react";

/** The column every page and the mobile top bar share, so the title and cards start on one line. */
export const pageColumn = "mx-auto w-full max-w-5xl px-gutter";

/** The title block at the top of every page. The buttons stay on the right until there is no room. */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-section flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
      <div className="flex min-w-[min(100%,18rem)] flex-1 flex-col gap-1.5">
        <h1 className="font-heading text-[clamp(22px,2.2vw,28px)] leading-tight font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm break-words text-muted-foreground">{description}</p>}
      </div>
      {/* On a phone the buttons share the row, so they end on the same edge as the cards. */}
      {actions && <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">{actions}</div>}
    </div>
  );
}

/**
 * The padded area every page sits in. Pages you read, such as lists and settings, keep the narrow
 * column. A `wide` page is a dashboard with columns side by side, so it gets more room.
 */
export function PageBody({ wide, children }: { wide?: boolean; children: ReactNode }) {
  return <div className={cn("page-body", pageColumn, wide && "max-w-7xl", "pt-4 pb-12 md:pt-14")}>{children}</div>;
}
