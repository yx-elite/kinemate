import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { type CSSProperties, type ReactNode, useId, useState } from "react";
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

/** One choice shown as a small picture with its name under it. */
export type TileChoice<T extends string> = { value: T; label: string; picture: CSSProperties };

/** A one-of-few choice as small pictures, three in a row. */
export function Tiles<T extends string>({ labelId, value, onChange, choices }: { labelId: string; value: T; onChange: (value: T) => void; choices: TileChoice<T>[] }) {
  return (
    <RadioGroup aria-labelledby={labelId} value={value} onValueChange={(next) => onChange(next as T)} className="grid grid-cols-3 gap-2">
      {choices.map(({ value: choice, label, picture }) => (
        <Radio.Root key={choice} value={choice} className="item group flex cursor-pointer flex-col gap-1 p-1 text-center text-[11.5px] text-muted-foreground data-checked:font-medium data-checked:text-foreground">
          {/* The tile recipe is a 24 px square: here it is a small picture, as wide as its column. */}
          <span aria-hidden style={{ width: "100%", height: "auto", aspectRatio: "4 / 3", ...picture }} className="tile block border" />
          {label}
        </Radio.Root>
      ))}
    </RadioGroup>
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

/** One colour with its name: a click opens the system's colour picker. */
export function ColourRow({ label, value, onChange }: { label: string; value: string; onChange: (colour: string) => void }) {
  return (
    <label className="flex h-8 items-center justify-between text-[13px] font-medium">
      {label}
      <input type="color" value={value} onChange={(event) => onChange(event.target.value)} className="field h-7 w-12 cursor-pointer p-0.5" />
    </label>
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
