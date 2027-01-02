"use client";

import { lookOverMachining, type Resolved } from "@kinemate/make";
import { t } from "@kinemate/words";
import { useMemo } from "react";
import { Group } from "./group";

/** How each made part is cut, from how many sides, and what makes it dearer than it has to be. What nobody looked at is said. */
export function MachiningList({ machine, onChoose }: { machine: Resolved; onChoose: (part: string) => void }) {
  const names = new Map(machine.parts.map((part) => [part.id, part.name]));
  const all = useMemo(() => lookOverMachining(machine), [machine]);
  return (
    <Group title={t("make.plan.machining.title")}>
      <ul className="flex flex-col gap-1.5">
        {all.map(({ part, how, setups, costly, unseen }) => (
          <li key={part} className="leading-4.5">
            <span className="flex gap-3">
              <button type="button" data-says={names.get(part)} onClick={() => onChoose(part)} className="link focus-ring min-w-0 flex-1 cursor-pointer truncate text-left text-foreground">
                {names.get(part)}
              </button>
              <span className="text-muted-foreground tabular-nums">{how ? t(`make.plan.machining.${how}`, { count: setups ?? 1 }) : t("make.plan.machining.none")}</span>
            </span>
            {[...costly.map(({ text }) => text), ...(unseen ? [t(`make.plan.machining.unseen.${unseen}`)] : [])].map((text) => (
              <span key={text} className="block text-(length:--fs-note) leading-4 text-muted-foreground">
                {text}
              </span>
            ))}
          </li>
        ))}
      </ul>
    </Group>
  );
}
