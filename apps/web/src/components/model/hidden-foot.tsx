"use client";

import { cn } from "cn";
import { CircleHelp, Eye, EyeOff, Focus } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { Button } from "@/components/ui/button";
import { CheckList, type Fasteners } from "./fasteners";
import { Tool } from "./stage-tools";
import type { HiddenParts } from "./use-hidden-parts";

const count = (n: number, one: string, many: string) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

/** One line of the foot: an icon, the words, and the buttons that undo it. `sub` lines up under the line above it. */
function Line({ icon, sub = false, children, buttons }: { icon?: ReactNode; sub?: boolean; children: ReactNode; buttons: ReactNode }) {
  return (
    <div className={cn("flex min-h-9 items-center gap-2", sub && "pl-5.5")}>
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {buttons}
    </div>
  );
}

/**
 * The foot of the parts card: what is hidden, in words, one fact a line, each with the button that
 * undoes it. While one part shows alone, only that: its name and **Show the rest**. Otherwise how
 * many parts you hid, with **Show all**, and the fasteners, which hide as a group at first, with
 * **Show** or **Hide**. In the builder's window a last line counts the parts that may be fasteners,
 * and **Check** lists them to answer.
 * Nothing hidden and no fasteners: no foot. It stays while the list scrolls, so it has a line on top.
 */
export function HiddenFoot({ hiding, fasteners, canEdit, selected, nameOf, onSelect }: { hiding: HiddenParts; fasteners: Fasteners; canEdit: boolean; selected: string | null; nameOf: (path: string) => string; onSelect: (path: string) => void }) {
  const foot = useRef<HTMLDivElement>(null);
  const check = canEdit ? fasteners.check : [];
  const hasFasteners = fasteners.paths.length > 0;
  const icon = (Icon: typeof Eye) => <Icon aria-hidden className="size-3.5 shrink-0" />;
  const checkButton = check.length > 0 && <CheckList parts={check} note={foot} onMark={fasteners.mark} onSelect={onSelect} />;
  const lines: ReactNode[] = [];
  if (hiding.only !== null) {
    lines.push(
      <Line
        key="only"
        icon={icon(Focus)}
        buttons={
          <Tool label="Show the rest" keys={selected === null || selected === hiding.only ? ["I", "I"] : undefined} render={<Button variant="raised" size="sm" className="shrink-0" onClick={() => hiding.showOnly(null)} />}>
            Show the rest
          </Tool>
        }
      >
        <span className="flex flex-col py-1.5 leading-tight">
          Showing only
          <span title={nameOf(hiding.only)} className="truncate font-medium text-foreground">
            {nameOf(hiding.only)}
          </span>
        </span>
      </Line>,
    );
  } else {
    // The parts you hid yourself, beside the fasteners, get their own line first.
    const yours = hiding.count > hiding.fasteners;
    if (yours)
      lines.push(
        <Line
          key="yours"
          icon={icon(EyeOff)}
          buttons={
            <Tool label="Show all" keys={["⇧H", "Shift+H"]} render={<Button variant="raised" size="sm" className="shrink-0" onClick={hiding.showAll} />}>
              Show all
            </Tool>
          }
        >
          <span className="text-foreground tabular-nums">{count(hiding.count, "part", "parts")}</span> hidden
        </Line>,
      );
    if (hasFasteners) {
      const hidden = hiding.fasteners > 0;
      lines.push(
        <Line
          key="fasteners"
          sub={yours && hidden}
          icon={yours && hidden ? undefined : icon(hidden ? EyeOff : Eye)}
          buttons={
            <Button variant="raised" size="sm" className="shrink-0" onClick={() => hiding.showFasteners(hidden)}>
              {hidden ? "Show" : "Hide"}
            </Button>
          }
        >
          {hidden ? (
            <>
              <span className="text-foreground tabular-nums">{hiding.fasteners.toLocaleString("en")}</span> {yours ? (hiding.fasteners === 1 ? "is a fastener" : "are fasteners") : hiding.fasteners === 1 ? "fastener hidden" : "fasteners hidden"}
            </>
          ) : (
            "Fasteners shown"
          )}
        </Line>,
      );
    }
    // The parts Kinemate isn't sure of, on a line of their own, so the line above keeps its words.
    if (checkButton)
      lines.push(
        <Line key="check" icon={icon(CircleHelp)} buttons={checkButton}>
          <span className="text-foreground tabular-nums">{check.length.toLocaleString("en")}</span> may be {check.length === 1 ? "a fastener" : "fasteners"}
        </Line>,
      );
  }
  if (lines.length === 0) return null;
  return (
    <div ref={foot} role="status" aria-label="Hidden parts" className="flex shrink-0 flex-col border-t py-0.5 pr-2.5 pl-3 text-[13px] text-muted-foreground">
      {lines}
    </div>
  );
}
