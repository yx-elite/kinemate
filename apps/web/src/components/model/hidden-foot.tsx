"use client";

import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { CircleHelp, Eye, EyeOff, Focus } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { Button } from "@/components/ui/button";
import { drawn } from "@/lib/drawn";
import { CheckList, type Fasteners } from "./fasteners";
import { FOOT_LINES } from "./stage-card";
import { Tool } from "./stage-tools";
import type { ShownHiding } from "./use-hidden-parts";

/** The small button at the end of a line. */
export const SLIM = "btn-slim h-5.5 shrink-0 px-1.5 text-(length:--fs-row) pointer-coarse:h-7";

/** A number of parts in the full text colour, so it stands out from the words round it. */
export const strong = (words: string) => <span className="text-foreground tabular-nums">{words}</span>;

/** One line of the foot, 27 px: an icon, the words, and the button that undoes it. `sub` lines up under the line above it. */
export function FootLine({ icon, sub = false, children, buttons }: { icon?: ReactNode; sub?: boolean; children: ReactNode; buttons?: ReactNode }) {
  return (
    <div className={cn("flex min-h-6.75 items-center gap-2 pointer-coarse:min-h-9", sub && "pl-5")}>
      {icon}
      <span className="min-w-0 flex-1">{children}</span>
      {buttons}
    </div>
  );
}

/**
 * The foot of the parts card: what is hidden, in words, one fact a line, each with the button that
 * undoes it. While some parts show alone, only that: the part's name, or how many and **Show the rest**. Otherwise how
 * many parts you hid, with **Show all**, and the fasteners, which hide as a group at first, with
 * **Show** or **Hide**. In the builder's window a last line counts the parts that may be fasteners,
 * and **Check** lists them to answer. While the stage shows a tour's film, `hiding` is what that leaves out,
 * and someone who only watches has no Show all.
 * Nothing hidden and no fasteners: no foot. It stays while the list scrolls, so it has a line on top.
 */
export function HiddenFoot({ hiding, fasteners, canEdit, hintsRest, onlyWords, onSelect }: { hiding: ShownHiding; fasteners: Pick<Fasteners, "paths" | "check" | "mark">; canEdit: boolean; /** Whether the key of Show only ends it now. */ hintsRest: boolean; /** What stands for the parts that show alone: a name, or how many. */ onlyWords: string; onSelect: (path: string) => void }) {
  const foot = useRef<HTMLDivElement>(null);
  const check = canEdit ? fasteners.check : [];
  const hasFasteners = fasteners.paths.length > 0;
  const icon = (Icon: typeof Eye) => <Icon aria-hidden className="size-3 shrink-0" />;
  const checkButton = check.length > 0 && <CheckList parts={check} note={foot} className={SLIM} onMark={fasteners.mark} onSelect={onSelect} />;
  const lines: ReactNode[] = [];
  if (hiding.only !== null) {
    lines.push(
      <FootLine
        key="only"
        icon={icon(Focus)}
        buttons={
          <Tool label={t("model.show.rest")} shortcut={hintsRest ? "showOnly" : undefined} render={<Button variant="raised" size="sm" className={SLIM} onClick={() => hiding.showOnly(null)} />}>
            {t("model.show.rest")}
          </Tool>
        }
      >
        <span className="flex flex-col py-1 leading-tight">
          {drawn("model.hidden.only", {
            part: (
              <span data-says={onlyWords} className="truncate font-medium text-foreground">
                {onlyWords}
              </span>
            ),
          })}
        </span>
      </FootLine>,
    );
  } else {
    // The parts you hid yourself, beside the fasteners, get their own line first.
    const yours = hiding.count > hiding.fasteners;
    if (yours)
      lines.push(
        <FootLine
          key="yours"
          icon={icon(EyeOff)}
          buttons={
            hiding.showAll && (
              <Tool label={hiding.showAllName ?? t("model.show.all")} shortcut="showAll" render={<Button variant="raised" size="sm" className={SLIM} onClick={hiding.showAll} />}>
                {t("model.show.all")}
              </Tool>
            )
          }
        >
          {drawn("model.hidden.parts", { count: hiding.count, parts: strong(t("counts.parts", { count: hiding.count })) })}
        </FootLine>,
      );
    if (hasFasteners) {
      const hidden = hiding.fasteners > 0;
      lines.push(
        <FootLine
          key="fasteners"
          sub={yours && hidden}
          icon={yours && hidden ? undefined : icon(hidden ? EyeOff : Eye)}
          buttons={
            <Button variant="raised" size="sm" className={SLIM} onClick={() => hiding.showFasteners(hidden)}>
              {t(hidden ? "model.show.show" : "model.show.hide")}
            </Button>
          }
        >
          {hidden ? drawn(yours ? "model.hidden.ofThem" : "model.hidden.fasteners", { count: hiding.fasteners, number: strong(numberText(hiding.fasteners)) }) : t("model.hidden.shown")}
        </FootLine>,
      );
    }
    // The parts Kinemate isn't sure of, on a line of their own, so the line above keeps its words.
    if (checkButton)
      lines.push(
        <FootLine key="check" icon={icon(CircleHelp)} buttons={checkButton}>
          {drawn("model.hidden.maybe", { count: check.length, number: strong(numberText(check.length)) })}
        </FootLine>,
      );
  }
  if (lines.length === 0) return null;
  return (
    <div ref={foot} role="status" aria-label={t("model.hidden.name")} className={FOOT_LINES}>
      {lines}
    </div>
  );
}
