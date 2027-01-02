"use client";

import { t } from "@kinemate/words";
import { Fullscreen, Scan } from "lucide-react";
import type { ReactNode } from "react";
import { separatorClass } from "@/components/ui/dropdown-menu";
import { BarTool, ToolsInCard } from "./bar-tool";
import { DisplayMenu } from "./display-menu";

/**
 * The last buttons of a simple 3D view's bar: back to the first view, fit, and how it is shown. `more` stands before them. Without room
 * only `shown` of them keep their place, and the others are rows in the card of the last one.
 */
export function ViewTools({ onReset, onFit, more, shown = "all" }: { onReset: () => void; onFit: () => void; more?: ReactNode; shown?: "all" | "fit" | "last" }) {
  const reset = <BarTool label={t("shortcuts.names.resetView")} shortcut="resetView" icon={<Scan size={16} />} onClick={onReset} />;
  const fit = <BarTool label={t("shortcuts.names.fit")} shortcut="fit" icon={<Fullscreen size={16} />} onClick={onFit} />;
  const all = shown === "all";
  return (
    <>
      {all && more}
      {all && reset}
      {shown !== "last" && fit}
      <DisplayMenu
        top={
          !all && (
            <>
              <div className="flex flex-col">
                <ToolsInCard>
                  {more}
                  {reset}
                  {shown === "last" && fit}
                </ToolsInCard>
              </div>
              <div aria-hidden className={separatorClass} />
            </>
          )
        }
      />
    </>
  );
}
