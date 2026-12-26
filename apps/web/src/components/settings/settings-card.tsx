import { t } from "@kinemate/words";
import type { ReactNode } from "react";
import { Turn } from "@/components/reveal";
import { SectionCard } from "@/components/section-card";
import { cn } from "cn";

/**
 * A titled tray of stacked setting rows inside an elevated sheet, split by thin lines. With `turn`,
 * the description and the rows belong to one thing, such as the AI you use: a new `turn` turns both
 * to the new content together (`Turn`).
 */
export function SettingsCard({ title, description, actions, turn, children }: { title?: ReactNode; description?: string; actions?: ReactNode; turn?: string; children: ReactNode }) {
  const rows = <dl className="divide-y divide-border/50">{children}</dl>;
  return (
    <SectionCard title={title} description={turn !== undefined && description ? <Turn id={turn}>{description}</Turn> : description} actions={actions}>
      {turn !== undefined ? <Turn id={turn}>{rows}</Turn> : rows}
    </SectionCard>
  );
}

/**
 * One column: a title (with optional tag and right-aligned quiet action), calm description, and the control or value underneath.
 * A row with only a title and an action is one line: the action sits beside the title, as tall as its line.
 * A `wide` action, such as a row of pictures, starts level with the title, and goes under the words where there is no room beside them.
 */
export function SettingsRow({
  label,
  tag,
  description,
  action,
  wide = false,
  children,
}: {
  label: string;
  tag?: ReactNode;
  description?: string;
  action?: ReactNode;
  wide?: boolean;
  children?: ReactNode;
}) {
  const short = !description && !children;
  return (
    <div className="flex flex-col gap-2.5 px-4 py-4">
      <div className={cn("flex justify-between gap-4", wide ? "flex-wrap items-start gap-y-2.5" : "items-center")}>
        <div className={cn("flex min-w-0 flex-col gap-0.5", wide && "min-h-(--control) justify-center")}>
          <dt className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
            <span>{label}</span>
            {tag}
          </dt>
          {description && <p className="text-[13px] leading-5 text-muted-foreground">{description}</p>}
        </div>
        {action && <div className={wide ? "max-w-full" : cn("shrink-0", short && "-my-1")}>{action}</div>}
      </div>
      {children && <dd className="min-w-0 text-sm break-words">{children}</dd>}
    </div>
  );
}

/** A status summary row: small label, prominent key fact, one quiet detail line, and an optional right-side action. */
export function SettingsStatus({
  label,
  value,
  detail,
  action,
  children,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
          <dd className="text-[17px] leading-6 font-semibold tracking-tight text-foreground">{value}</dd>
          {detail && <p className="text-[13px] leading-5 text-muted-foreground">{detail}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </div>
  );
}

/** Shown when the settings file can't be read, so the person knows which file to fix. */
export function SettingsProblem({ message }: { message: string }) {
  return (
    <div role="alert" className="card flex flex-col gap-1 p-card text-sm">
      <p className="font-medium text-bad">{t("settings.broken.title")}</p>
      <p className="break-words text-muted-foreground">{message}</p>
      <p className="text-muted-foreground">{t("settings.broken.help")}</p>
    </div>
  );
}
