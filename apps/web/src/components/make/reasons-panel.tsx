"use client";

import type { ChangeState, MotionFile } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { PanelHead } from "@/components/model/panel";
import { CARD_TITLE } from "@/components/model/stage-card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Group, LookAt, Mark } from "./group";

/** Why each thing changes, what was turned down, and what programs checked and what they didn't. */
export function ReasonsPanel({ state, motion, onChoose }: { state: ChangeState | undefined; motion: MotionFile | null; onChoose: (path: string) => void }) {
  const { change = null, look = [], checked = null } = state ?? {};
  return (
    <>
      <PanelHead>
        <h2 className={CARD_TITLE}>{t("make.change.why.title")}</h2>
        <span className="flex-1" />
      </PanelHead>
      <ScrollArea className="min-h-0 flex-auto" fade>
        <div className="flex flex-col gap-4 px-3 pb-4 text-(length:--fs-row)">
          {!change && <p className="text-muted-foreground">{t("make.change.why.none")}</p>}
          <LookAt look={look} onChoose={onChoose} />
          {change && (
            <>
              <Reasons title={t("make.change.why.does")} rows={change.parts.map(({ what, why }) => ({ what, why }))} />
              <Reasons title={t("make.change.why.ends")} rows={(change.ends ?? []).map(({ step, to, why }) => ({ what: strokeOf(motion, step, to), why }))} />
              <Reasons title={t("make.change.why.turnedDown")} rows={(change.turnedDown ?? []).map(({ way, why }) => ({ what: way, why }))} />
            </>
          )}
          {change && checked && (
            <Group title={t("make.change.why.checked")}>
              <p className="flex gap-2 leading-4.5">
                <Mark ok={look.length === 0} />
                <span>
                  {checked.moments > 1 ? t("make.change.why.cycle", { moments: checked.moments }) : t("make.change.why.still")}
                  <span className="block text-(length:--fs-note) leading-4 text-muted-foreground">{t("make.change.why.not")}</span>
                </span>
              </p>
            </Group>
          )}
          {change?.notes && change.notes.length > 0 && (
            <Group title={t("make.change.why.notes")}>
              <ul className="flex list-disc flex-col gap-1 pl-4 leading-4.5">
                {change.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </Group>
          )}
        </div>
      </ScrollArea>
    </>
  );
}

/** Where a step ends now, in the words of the timeline: the group it moves, and how far. */
function strokeOf(motion: MotionFile | null, id: string, to: number): string {
  const step = motion?.steps.find((one) => one.id === id);
  const group = step?.do === "move" ? motion!.groups.find((one) => one.id === step.group) : undefined;
  return t("make.change.why.end", { name: group?.name ?? id, to: numberText(to, 2), unit: group?.kind === "turn" ? "°" : "mm" });
}

function Reasons({ title, rows }: { title: string; rows: { what: string; why: string }[] }) {
  if (rows.length === 0) return null;
  return (
    <Group title={title}>
      <ul className="flex flex-col gap-2">
        {rows.map(({ what, why }, k) => (
          <li key={k} className="leading-4.5">
            {what}
            <span className="block text-(length:--fs-note) leading-4 text-muted-foreground">{why}</span>
          </li>
        ))}
      </ul>
    </Group>
  );
}
