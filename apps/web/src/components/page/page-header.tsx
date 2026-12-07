import type { ReactNode } from "react";

/** The title block at the top of every page. */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="font-heading text-[clamp(22px,2.2vw,28px)] leading-tight font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

/** The padded area every page sits in. */
export function PageBody({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-5xl px-[max(2.4vw,16px)] pt-4 pb-12">{children}</div>;
}
