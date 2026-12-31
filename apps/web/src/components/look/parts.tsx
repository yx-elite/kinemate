import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Check, ChevronDown, Info as InfoIcon } from "lucide-react";
import { createContext, type CSSProperties, type ReactNode, use, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DOTS } from "@/components/status-dot";
import { ColourInput } from "./colour-picker";
import { GLIDE } from "@/lib/glide";

/**
 * A segmented choice in the panel, such as the panel's tabs: it fills the panel's width, and all its
 * parts are as wide, each word in the middle of its own. Only a word that needs more room, as in another language, gets it.
 */
export const EVEN = "flex w-full *:min-w-min *:flex-1 *:px-1";
/** A few even choices at the right of a `Row`, all one width, so their edges line up down the panel. Only words that need more room get it. */
export const ROW_CHOICES = "flex min-w-40 shrink-0 *:min-w-min *:flex-1 *:px-1";

/** An "i" beside a setting's name: what the setting does, shown only when asked for. */
export function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger aria-label={t("look.about", { setting: label })} className="focus-ring item grid size-5 place-items-center text-muted-foreground hover:text-foreground aria-expanded:text-foreground">
        <InfoIcon aria-hidden className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" className="w-64 px-3 py-2.5 text-xs text-muted-foreground">
        {children}
      </PopoverContent>
    </Popover>
  );
}

/**
 * One setting with its name above it, and an "i" for what it does when `info` says. `action` sits at
 * the right of the name's row, such as a way into a choice's own settings: it shows up there, so the
 * rows below never move.
 */
export function Group({ label, info, action, guide, children }: { label: string; info?: ReactNode; action?: ReactNode; /** What the guide knows it by. */ guide?: string; children: (labelId: string) => ReactNode }) {
  const id = useId();
  return (
    <div data-guide={guide} className={cn("flex flex-col gap-2", guide && "guide-area")}>
      <div className="flex h-5 items-center gap-1">
        <p id={id} className="text-[13px] font-medium">
          {label}
        </p>
        {info && <Info label={label}>{info}</Info>}
        {action && <div className="ml-auto flex items-center">{action}</div>}
      </div>
      {children(id)}
    </div>
  );
}

/** One choice shown as a small picture with its name under it. */
export type TileChoice<T extends string> = { value: T; label: string; picture: CSSProperties; disabled?: boolean };

/**
 * A one-of-few choice as small pictures, four in a row. Null chooses none of them. Square pictures
 * are places; `round` ones are balls, for the light, so the two never look alike. `disabled`, the choice shows but can't change; one
 * tile can be off by itself.
 */
export function Tiles<T extends string>({ labelId, value, onChange, choices, round = false, disabled }: { labelId: string; value: T | null; onChange: (value: T) => void; choices: TileChoice<T>[]; round?: boolean; disabled?: boolean }) {
  return (
    <RadioGroup aria-labelledby={labelId} value={value} onValueChange={(next) => onChange(next as T)} disabled={disabled} className="grid grid-cols-4 gap-2">
      {choices.map(({ value: choice, label, picture, disabled: off }) => (
        <Radio.Root key={choice} value={choice} disabled={off} className="pick group flex min-w-0 cursor-pointer flex-col gap-2 p-1 text-center text-[11.5px] leading-tight text-balance text-muted-foreground data-checked:font-medium data-checked:text-foreground data-disabled:cursor-default data-disabled:not-data-checked:opacity-50">
          {/* As wide as its column. A ball needs no edge: its picture has one. The chosen one is ringed and checked. */}
          <span aria-hidden data-picture style={{ width: "100%", height: "auto", aspectRatio: "1", ...picture }} className={cn("relative block", round ? "rounded-full" : "tile-picture border")}>
            <span className="absolute top-1 right-1 hidden size-4 place-items-center rounded-full bg-primary text-primary-foreground group-data-checked:grid">
              <Check size={10} strokeWidth={3.5} />
            </span>
          </span>
          {/* A long name, such as "Checker plate", may use the tile's padding too, and takes a second line when it still does not fit, never wider than its column. */}
          <span className="-mx-1">{label}</span>
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}

/** One slider with its name and its value above it, and an "i" for what it does when `info` says. */
export function Setting({ label, value, info, children }: { label: string; value: string; info?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex h-5 items-center gap-1 text-[13px] font-medium">
        {label}
        {info && <Info label={label}>{info}</Info>}
        <span className="ml-auto text-xs font-normal text-muted-foreground tabular-nums">{value}</span>
      </div>
      {children}
    </div>
  );
}

/**
 * A setting on one line: its name on the left, with an "i" for what it does when `info` says, and
 * its control, such as a switch or a few choices, on the right.
 */
export function Row({ label, info, children }: { label: ReactNode; info?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-between gap-3 text-[13px] font-medium">
      <span className="flex min-w-0 items-center gap-1">
        {label}
        {info && typeof label === "string" && <Info label={label}>{info}</Info>}
      </span>
      {children}
    </div>
  );
}

/** One colour with its name beside it. The well names itself to screen readers. */
export function ColourRow(colour: Omit<Parameters<typeof ColourInput>[0], "className">) {
  return (
    <Row label={<span aria-hidden>{colour.label}</span>}>
      <ColourInput {...colour} />
    </Row>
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
          {t("look.advanced")}
          <ChevronDown className={cn("size-4 transition-transform", GLIDE, !open && "-rotate-90")} />
        </button>
      </div>
      {open && <div className="flex flex-col gap-4">{children}</div>}
    </>
  );
}

/** Whether what you see is saved for everyone, on its way there, or only yours to try. */
export type LookState = "saved" | "saving" | "trying";

/**
 * Why a look you try isn't saved, for the foot of every tab: only the builder can save, when it is undefined. The
 * panel sets it once: while the stage shows an old version or another STEP file, the reason is that, not who builds.
 */
export const TryingWhy = createContext<string | undefined>(undefined);

/**
 * Whether the look is saved, in the foot. Saved is the quiet, usual state: a grey check, no colour.
 * Saving shows the busy dot; a look only you see, because someone else builds, a hollow one.
 */
function SaveState({ state }: { state: LookState }) {
  const why = use(TryingWhy);
  const words = state === "saved" ? t("look.saved") : state === "saving" ? t("look.saving") : (why ?? t("look.onlyBuilder"));
  return (
    <span role="status" aria-label={t("pages.look")} className="flex min-w-0 items-center gap-1.5">
      <span aria-hidden className="grid size-3 shrink-0 place-items-center">
        {state === "saved" ? <Check className="size-3" strokeWidth={2.5} /> : <span className={cn("size-2 rounded-full", DOTS[state === "saving" ? "busy" : "empty"])} />}
      </span>
      <span className="truncate" data-says={words}>
        {words}
      </span>
    </span>
  );
}

/** One tab of settings: the settings scroll, and the foot with whether they are saved and their Reset button stays. */
export function Settings({ children, state, reset, chosen, onReset }: { children: ReactNode; state: LookState; reset: string; chosen: object; onReset: () => void }) {
  return (
    <>
      <ScrollArea className="arrive" viewportClassName="flex flex-col gap-4 px-3 pt-2 pb-3">{children}</ScrollArea>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
        <SaveState state={state} />
        <Button variant="raised" size="sm" className="shrink-0" disabled={Object.keys(chosen).length === 0} onClick={onReset}>
          {reset}
        </Button>
      </div>
    </>
  );
}
