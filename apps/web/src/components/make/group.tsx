import type { MakeTalk } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Check, CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

/** Some lines of a panel under their small name. */
export function Group({ title, about, children }: { title: string; about?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-(length:--fs-note) text-muted-foreground">{title}</h3>
      {children}
      {about && <p className="text-(length:--fs-note) leading-4 text-muted-foreground">{about}</p>}
    </section>
  );
}

/** Whether something is right. */
export const Mark = ({ ok }: { ok: boolean }) => (ok ? <Check aria-hidden size={13} className="mt-0.5 shrink-0 text-muted-foreground" /> : <CircleAlert aria-hidden size={13} className="mt-0.5 shrink-0 text-destructive" />);

/** What the programs found and nobody mended. A click shows where it is. */
export function LookAt({ look, onChoose }: { look: MakeTalk["look"]; onChoose: (about: string) => void }) {
  if (look.length === 0) return null;
  return (
    <Group title={t("make.plan.lookAt")}>
      <ul className="flex flex-col gap-1">
        {look.map(({ about, text }) => (
          <li key={`${about} ${text}`}>
            <button type="button" onClick={() => onChoose(about)} className="card-row -mx-1.5 flex w-[calc(100%+12px)] cursor-pointer gap-2 px-1.5 py-1 text-left leading-4.5">
              <Mark ok={false} />
              <span className="min-w-0 wrap-anywhere">{text}</span>
            </button>
          </li>
        ))}
      </ul>
    </Group>
  );
}
