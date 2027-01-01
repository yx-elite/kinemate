import type { ComponentProps, ReactElement } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** A path has no spaces to break at, and a tip with two facts gives each a line. */
export const TIP_WORDS = "whitespace-pre-line wrap-anywhere";

/**
 * Says in the app's own tooltip what a thing is while you point at it, such as a button with only an icon. Never the browser's
 * `title`, which looks like no part of the app and lies over its menus. `data-tip` tells the language test that a cut text shows
 * whole there. What a dialog or a menu gives its trigger goes on to the button in it, so a `trigger` may be a `Tip` too.
 *
 * `disabled` keeps it away, and puts away one that is open, such as while you drag what it stands on.
 *
 * For a name that may be cut off, and for the rows of a long list, put `data-says` on the element instead: see `Says`.
 */
export const Tip = ({ label, side, disabled, children, ...given }: { label: string; side?: "top" | "bottom"; disabled?: boolean; children: ReactElement } & Omit<ComponentProps<typeof TooltipTrigger>, "render" | "children" | "disabled">) => (
  <Tooltip disabled={disabled}>
    <TooltipTrigger {...given} data-tip={label} render={children} />
    <TooltipContent side={side} className={TIP_WORDS}>
      {label}
    </TooltipContent>
  </Tooltip>
);
