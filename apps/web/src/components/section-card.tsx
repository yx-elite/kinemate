import type { ReactNode } from "react";

type SectionCardProps = {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  titleId?: string;
  ariaLabel?: string;
  children?: ReactNode;
};

/**
 * A titled section framed by an outer tray with an elevated inner sheet.
 * Keeps header text and sheet rows aligned on the same 21 px inset (5 px tray + 16 px padding).
 * The description sits right under its title. The buttons stay on the right: in a narrow card the
 * description wraps beside them, so a button never drops onto a line of its own.
 */
export function SectionCard({ title, description, actions, titleId, ariaLabel, children }: SectionCardProps) {
  return (
    <section aria-labelledby={titleId} aria-label={titleId ? undefined : ariaLabel} className="tray">
      {(title || actions) && (
        <div className="flex min-h-11 items-center justify-between gap-x-4 px-4 py-3">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            {title && (
              <h2 id={titleId} className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                {title}
              </h2>
            )}
            {description && <div className="text-[13px] leading-5 text-muted-foreground">{description}</div>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      {children && <div className="sheet overflow-hidden">{children}</div>}
    </section>
  );
}
