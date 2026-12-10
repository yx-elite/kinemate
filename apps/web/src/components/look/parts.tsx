import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { GLIDE } from "@/lib/glide";

/**
 * A segmented choice in the panel: it fills the panel's width, and every word gets the same room
 * around it. So a long word has a wider part than a short one, and the gaps between words match.
 */
export const HUG = "flex w-full *:flex-auto *:px-1.5";

/** One setting with its name above it. */
export function Group({ label, hint, children }: { label: string; hint?: ReactNode; children: (labelId: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <p id={id} className="text-[13px] font-medium">
        {label}
      </p>
      {children(id)}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** One slider with its name and its value above it. */
export function Setting({ label, value, children }: { label: string; value: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex items-baseline justify-between text-[13px] font-medium">
        {label}
        <span className="text-xs font-normal text-muted-foreground tabular-nums">{value}</span>
      </p>
      {children}
    </div>
  );
}

/** The settings most people never need, folded shut under "Advanced" until asked for. */
export function Advanced({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* Shut, the row sits right on the foot's line, with the same room above and below its word. */}
      <div className={cn("-mx-3 border-t", !open && "-mb-3")}>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="focus-ring flex h-9 w-full items-center justify-between px-3 text-[13px] font-medium text-muted-foreground hover:text-foreground aria-expanded:text-foreground">
          Advanced
          <ChevronDown className={cn("size-4 transition-transform", GLIDE, !open && "-rotate-90")} />
        </button>
      </div>
      {open && <div className="flex flex-col gap-4">{children}</div>}
    </>
  );
}

/** One tab of settings: the settings scroll, and the foot with its Reset button stays. */
export function Settings({ children, note, reset, chosen, onReset }: { children: ReactNode; note: string; reset: string; chosen: object; onReset: () => void }) {
  return (
    <>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-3 pt-2 pb-3">{children}</div>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t py-1.5 pr-1.5 pl-3 text-xs text-muted-foreground">
        {note}
        <Button variant="raised" size="sm" disabled={Object.keys(chosen).length === 0} onClick={onReset}>
          {reset}
        </Button>
      </div>
    </>
  );
}
