"use client";

import type { PanelId } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { PanelLeftClose, PanelRightClose } from "lucide-react";
import { createContext, type HTMLAttributes, type ReactNode, useContext } from "react";
import { XIcon } from "@/components/icons/x";
import { Button } from "@/components/ui/button";
import { CARD_TITLE } from "./stage-card";
import { Tool } from "./stage-tools";

/** What a panel's own content needs to know about where the panel stands. */
export type PanelPlace = {
  id: PanelId;
  /** The side it stands on, or null while it floats over the 3D view. */
  side: "left" | "right" | null;
  /** Spread on the title row: you take the panel by it to drag it elsewhere, and a right-click lists its places. */
  grip: HTMLAttributes<HTMLElement>;
  /** Folds the side it stands on away. */
  onFold: () => void;
};

const NOWHERE: PanelPlace = { id: "details", side: null, grip: {}, onFold: () => {} };
const PanelContext = createContext<PanelPlace>(NOWHERE);
export const PanelProvider = PanelContext.Provider;

/** Where the panel around this stands. A docked one fills its side: no card, no corners, no shadow of its own. */
export const usePanel = () => useContext(PanelContext);

/**
 * The title row of a panel, 40 px: you drag the panel by it. Its last button folds the side away while
 * the panel is docked, and closes the card (`onClose`) while it floats. `fold` and `close` name the two, such as "Fold the
 * parts" and "Close the step". `children` are the title and the buttons before that one.
 */
export function PanelHead({ fold = t("model.panels.foldThis"), close, onClose, className, children }: { fold?: string; close?: string; onClose?: () => void; className?: string; children: ReactNode }) {
  const { side, grip, onFold } = usePanel();
  const Fold = side === "left" ? PanelLeftClose : PanelRightClose;
  return (
    <div {...grip} className={cn("panel-grip flex h-10 shrink-0 items-center gap-1.5 pr-1.5 pl-3", className)}>
      {children}
      {side ? (
        <Tool label={fold} side="bottom" render={<Button variant="quiet" size="icon-sm" onClick={onFold} />}>
          <Fold />
        </Tool>
      ) : (
        onClose && (
          <Button variant="quiet" size="icon-sm" aria-label={close} onClick={onClose}>
            <XIcon size={14} />
          </Button>
        )
      )}
    </div>
  );
}

/** A docked panel while it has nothing to show, such as before you choose a part: its title row, and in the middle what to do. */
export function EmptyPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <PanelHead>
        <span className="flex-1" />
      </PanelHead>
      <div className="m-auto flex max-w-56 flex-col gap-0.5 p-4 text-center text-(length:--fs-row) leading-4.5 text-muted-foreground">
        <p className={cn(CARD_TITLE, "text-foreground")}>{title}</p>
        <p>{children}</p>
      </div>
    </>
  );
}
