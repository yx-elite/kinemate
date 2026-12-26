import type { ReactElement } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Says in the app's own tooltip what a thing is while you point at it, such as a button with only an icon. Never the browser's `title`, which looks like no part of the app. `data-tip` tells the language test that a cut text shows whole there. */
export const Tip = ({ label, children }: { label: string; children: ReactElement }) => (
  <Tooltip>
    <TooltipTrigger data-tip={label} render={children} />
    <TooltipContent>{label}</TooltipContent>
  </Tooltip>
);
