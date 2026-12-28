"use client";

import { t } from "@kinemate/words";
import { cn } from "cn";
import { CARD_TITLE } from "@/components/model/stage-card";
import { useKeptWidth } from "@/hooks/use-kept-width";

/** The panel on a desk: how wide it may be. Every tab has the same width. */
export const LOOK_WIDTH = { least: 296, start: 320, most: 480 };

/** How wide you left the panel on this browser, and a way to change it. The first HTML shows it as new. */
export const useLookWidth = () => useKeptWidth("km-look-panel", LOOK_WIDTH);

/** The panel's title. Whether what you see is saved shows in each tab's foot. */
export function LookTitle() {
  return <h2 className={cn(CARD_TITLE, "mr-auto")}>{t("pages.look")}</h2>;
}
