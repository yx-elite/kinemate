import type { ReactNode } from "react";

type SectionCardProps = {
  title?: ReactNode;
  description?: string;
  actions?: ReactNode;
  titleId?: string;
  ariaLabel?: string;
  children?: ReactNode;
};

/**
 * A titled section framed by an outer tray with an elevated inner sheet, Clerk-style.
 * Keeps header text and sheet rows aligned on the same 21 px inset (5 px tray + 16 px padding).
 */
export function SectionCard({ title, description, actions, titleId, ariaLabel, children }: SectionCardProps) {
  return (
    <section aria-labelledby={titleId} aria-label={titleId ? undefined : ariaLabel} className="tray">
      {(title || actions) && (
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5">
          <div className="flex min-w-0 flex-col gap-0.5">
            {title && (
              <h2 id={titleId} className="text-sm font-semibold">
                {title}
              </h2>
            )}
            {description && <p className="text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      {children && <div className="sheet overflow-hidden">{children}</div>}
    </section>
  );
}
