"use client";

import { t } from "@kinemate/words";
import { cn } from "cn";
import { Pipette, X } from "lucide-react";
import { createContext, type KeyboardEvent, type PointerEvent, useContext, useState } from "react";
import { type Choice, Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { channels, distance, hexOf, hexToHsl, type Hsl, hslToHex, isHex } from "@/lib/colour-space";
import { EVEN } from "./parts";

/** The CAD colours of the machine on the stage, the most used first: ready-made colours in every colour picker of the panel. */
export const MachineColours = createContext<readonly string[]>([]);

/** How many colours stand in a row of the grid and of the machine's strip. */
const COLUMNS = 12;

/** The hues of the grid's columns, from cyan round to green, as on a colour wheel. */
const HUES = [195, 212, 232, 262, 292, 330, 355, 12, 28, 45, 55, 80];
/** The lightness of the grid's rows under the greys, from dark to light. */
const LIGHTS = [0.18, 0.26, 0.34, 0.42, 0.5, 0.6, 0.7, 0.8, 0.88];

/** The grid: a row of greys from white to black, then every hue from dark to light. */
const GRID = [
  ...Array.from({ length: COLUMNS }, (_, at) => hslToHex({ h: 0, s: 0, l: 1 - at / (COLUMNS - 1) })),
  ...LIGHTS.flatMap((l) => HUES.map((h) => hslToHex({ h, s: l > 0.8 ? 0.9 : 0.85, l }))),
];

type Tab = "grid" | "spectrum" | "sliders";
const tabs = (): Choice<Tab>[] => [
  { value: "grid", label: t("look.picker.tabs.grid") },
  { value: "spectrum", label: t("look.picker.tabs.spectrum") },
  { value: "sliders", label: t("look.picker.tabs.sliders") },
];

/** The browser's eyedropper, which picks a colour anywhere on the screen. Only some browsers have it. */
type EyeDropper = new () => { open: () => Promise<{ sRGBHex: string }> };

type Colour = { label: string; value?: string; onChange: (colour: string) => void };

/**
 * A colour well, named for screen readers. A click opens our own picker, the same on every system:
 * a grid of ready colours, a spectrum and sliders for any other, the machine's own colours in a strip,
 * and the colour as hex to type or paste, beside the eyedropper where the browser has one. Every
 * change shows at once. `value` may be absent for a multi-colour part that has no single colour yet.
 * `disabled`, the colour shows but can't change.
 */
export function ColourInput({ label, value, onChange, className, disabled }: Colour & { className?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger aria-label={label} disabled={disabled} className={cn("field focus-ring h-6 w-11 shrink-0 cursor-pointer p-0.5 disabled:cursor-default disabled:opacity-50", className)}>
        <span aria-hidden className="swatch block size-full" style={{ background: value ?? "var(--km-hover)" }} />
      </PopoverTrigger>
      <PopoverContent side="bottom" align="end" aria-label={label} className="w-72 gap-3 px-3 pt-0 pb-3">
        <Picker label={label} value={value} onChange={(colour) => onChange(colour.toLowerCase())} onClose={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

/** What the picker holds, from its title down to the hex. */
function Picker({ label, value, onChange, onClose }: Colour & { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("grid");
  const machine = useContext(MachineColours);
  // Lightest grey first and darkest last, then the colours round the wheel: a row that reads calmly.
  const strip = [...machine.slice(0, COLUMNS * 2)].sort(byShade);
  const picked = value && isHex(value) ? value : hslToHex({ h: 0, s: 0, l: 0.5 });
  return (
    <>
      <div className="-mr-1.5 flex h-11 items-center justify-between">
        <h3 className="text-sm font-semibold">{t("look.picker.title")}</h3>
        <Button variant="quiet" size="icon-sm" aria-label={t("common.close")} onClick={onClose}>
          <X />
        </Button>
      </div>
      <Segmented size="sm" label={t("look.picker.by")} value={tab} onChange={setTab} choices={tabs()} className={EVEN} />
      {tab === "grid" && <Swatches label={t("look.picker.grid")} colours={GRID} value={value ?? ""} onPick={onChange} near />}
      {tab === "spectrum" && <Spectrum value={picked} onChange={onChange} />}
      {tab === "sliders" && <Sliders value={picked} onChange={onChange} />}
      {strip.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground">{t("look.picker.machine")}</p>
          <Swatches label={t("look.picker.machineLabel")} colours={strip} value={value ?? ""} onPick={onChange} />
        </div>
      )}
      <HexRow label={label} value={value ?? ""} onChange={onChange} />
    </>
  );
}

/** Greys by lightness, from light to dark, before the colours, which go round the wheel. */
function byShade(one: string, other: string) {
  // A grey has red, green and blue within 20 of each other, out of 255, also a pale blue grey.
  const grey = (colour: string) => Math.max(...channels(colour)) - Math.min(...channels(colour)) < 20;
  if (grey(one) !== grey(other)) return grey(one) ? -1 : 1;
  const [a, b] = [hexToHsl(one), hexToHsl(other)];
  return grey(one) ? b.l - a.l : a.h - b.h;
}

/**
 * Colours as one block of squares, twelve to a row, with no gaps between them. The chosen one wears
 * a frame. With `near`, the square closest to a colour not in the block wears a lighter one. The arrow
 * keys move from square to square.
 */
function Swatches({ label, colours, value, onPick, near = false }: { label: string; colours: readonly string[]; value: string; onPick: (colour: string) => void; near?: boolean }) {
  const chosen = colours.indexOf(value);
  const closest = near && chosen < 0 && isHex(value) ? colours.reduce((best, colour, at) => (distance(colour, value) < distance(colours[best], value) ? at : best), 0) : -1;
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -COLUMNS, ArrowDown: COLUMNS }[event.key];
    const squares = [...event.currentTarget.querySelectorAll("button")];
    const at = squares.indexOf(document.activeElement as HTMLButtonElement);
    if (step === undefined || at < 0) return;
    event.preventDefault();
    squares[Math.min(squares.length - 1, Math.max(0, at + step))]?.focus();
  };
  const first = chosen >= 0 ? chosen : 0;
  return (
    <div role="group" aria-label={label} onKeyDown={move} className="swatches grid grid-cols-12">
      {colours.map((colour, at) => (
        <button
          key={colour}
          type="button"
          aria-label={colour}
          aria-pressed={at === chosen}
          data-near={at === closest || undefined}
          tabIndex={at === first ? 0 : -1}
          onClick={() => onPick(colour)}
          style={{ background: colour }}
          className="aspect-square"
        />
      ))}
    </div>
  );
}

/**
 * Every hue from left to right, white at the top and black at the bottom, the pure colour across the
 * middle. Drag in it, or use the arrow keys: left and right turn the hue, up and down lighten it.
 */
function Spectrum({ value, onChange }: { value: string; onChange: (colour: string) => void }) {
  /** The place you picked last. White and black are one colour at every hue, and so is red at both sides, so the colour alone can't say where you are. */
  const [picked, setPicked] = useState<Hsl>();
  const { h, l } = picked && hslToHex(picked) === value ? picked : hexToHsl(value);
  const put = (place: Hsl) => {
    setPicked(place);
    onChange(hslToHex(place));
  };
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const y = Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
    put({ h: x * 360, s: 1, l: 1 - y });
  };
  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    const turn = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, 0.03], ArrowDown: [0, -0.03] }[event.key];
    if (!turn) return;
    event.preventDefault();
    put({ h: (h + turn[0] + 360) % 360, s: 1, l: Math.min(1, Math.max(0, l + turn[1])) });
  };
  const rainbow = `linear-gradient(to right, ${[0, 60, 120, 180, 240, 300, 360].map((hue) => hslToHex({ h: hue, s: 1, l: 0.5 })).join(", ")})`;
  const shade = `linear-gradient(${hslToHex({ h: 0, s: 0, l: 1 })}, transparent 50%, ${hslToHex({ h: 0, s: 0, l: 0 })})`;
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={t("look.picker.tabs.spectrum")}
      aria-valuetext={value.toUpperCase()}
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={Math.round(h)}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        pick(event);
      }}
      onPointerMove={(event) => event.currentTarget.hasPointerCapture(event.pointerId) && pick(event)}
      onKeyDown={press}
      style={{ backgroundImage: `${shade}, ${rainbow}` }}
      className="swatches focus-ring relative h-44 cursor-crosshair touch-none"
    >
      <span aria-hidden className="handle absolute size-6 -translate-x-1/2 -translate-y-1/2" style={{ left: `${(h / 360) * 100}%`, top: `${(1 - l) * 100}%`, background: value }} />
    </div>
  );
}

/** Red, green and blue, each on a bed that shows where it leads, with its number to type. */
function Sliders({ value, onChange }: { value: string; onChange: (colour: string) => void }) {
  const parts = channels(value);
  /** The colour with one of its parts, `at`, set to `to`. */
  const withPart = (at: number, to: number) => hexOf(...(parts.map((part, which) => (which === at ? to : part)) as [number, number, number]));
  return (
    <div className="flex flex-col gap-3">
      {(["red", "green", "blue"] as const).map((part, at) => {
        const name = t(`look.picker.parts.${part}`);
        const set = (to: number) => onChange(withPart(at, to));
        return (
          <div key={part} className="flex flex-col gap-1.5">
            <p className="text-xs text-muted-foreground">{name}</p>
            <div className="flex items-center gap-2">
              <Slider label={name} value={parts[at]} min={0} max={255} step={1} onChange={set} bed={<span className="block size-full" style={{ background: `linear-gradient(to right, ${withPart(at, 0)}, ${withPart(at, 255)})` }} />} />
              <PartInput label={name} value={parts[at]} onChange={set} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** A number from 0 to 255 to type. It changes the colour once it is one; what you type stays while you type. */
function PartInput({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string>();
  return (
    <Input
      aria-label={t("look.picker.range", { part: label })}
      inputMode="numeric"
      value={draft ?? String(value)}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = Number(event.target.value);
        if (event.target.value !== "" && Number.isInteger(next) && next >= 0 && next <= 255) onChange(next);
      }}
      onBlur={() => setDraft(undefined)}
      className="h-7 w-12 shrink-0 px-1 text-center text-xs tabular-nums"
    />
  );
}

/** The colour as hex, with a chip of it, to type or paste, and the eyedropper beside it where the browser has one. */
function HexRow({ label, value, onChange }: { label: string; value: string; onChange: (colour: string) => void }) {
  const [draft, setDraft] = useState<string>();
  // Asked for only while the picker is open, in the browser.
  const Dropper = (window as { EyeDropper?: EyeDropper }).EyeDropper;
  const pickFromScreen = async (dropper: EyeDropper) => {
    try {
      onChange((await new dropper().open()).sRGBHex);
    } catch {
      // Esc closes the eyedropper without a colour: nothing changes.
    }
  };
  return (
    <div className="flex items-center gap-1.5">
      <div className="relative min-w-0 flex-1">
        <span aria-hidden className="swatch absolute top-1 left-1 size-5" style={{ background: value || "var(--km-hover)" }} />
        <Input
          aria-label={t("look.picker.hex", { colour: label })}
          spellCheck={false}
          value={draft ?? value.toUpperCase()}
          onChange={(event) => {
            const typed = event.target.value.trim();
            setDraft(typed);
            const hex = typed.startsWith("#") ? typed : `#${typed}`;
            if (isHex(hex)) onChange(hex);
          }}
          onBlur={() => setDraft(undefined)}
          className="h-7 pl-8 text-xs uppercase tabular-nums"
        />
      </div>
      {Dropper && (
        <Button variant="raised" size="icon-sm" aria-label={t("look.picker.fromScreen")} onClick={() => void pickFromScreen(Dropper)}>
          <Pipette />
        </Button>
      )}
    </div>
  );
}
