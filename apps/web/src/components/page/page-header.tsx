import { cn } from "cn";
import type { ReactNode } from "react";

/** The column every page and the mobile top bar share, so the title and cards start on one line. */
export const pageColumn = "mx-auto w-full max-w-5xl px-gutter";

/** How a page's title looks. */
export const PAGE_TITLE = "font-heading text-[clamp(22px,2.2vw,28px)] leading-tight font-semibold tracking-tight";

/** The title block at the top of every page. The buttons stay on the right until there is no room. A `title` that is more than words, such as `WorkspaceTitle`, brings its own heading. */
export function PageHeader({ title, description, actions }: { title: ReactNode; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-section flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
      <div data-reflow="" className="flex min-w-[min(100%,18rem)] flex-1 flex-col gap-1.5">
        {typeof title === "string" ? <h1 className={PAGE_TITLE}>{title}</h1> : title}
        {description && <p className="text-sm break-words text-muted-foreground">{description}</p>}
      </div>
      {/* On a phone the buttons share the row, so they end on the same edge as the cards. */}
      {actions && <div data-reflow="" className="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">{actions}</div>}
    </div>
  );
}

/** The padded area of a page you read, such as the settings: a narrow column. A page that uses the room it has is a `WidePage`. */
export function PageBody({ children }: { children: ReactNode }) {
  return <div className={cn("page-body", pageColumn, "pt-4 pb-12 md:pt-14")}>{children}</div>;
}
