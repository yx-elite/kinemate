"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { sceneTiles } from "@kinemate/design/tokens";
import { type Light, LIGHT_LIMITS, litBy, type Scene, type Sun, SUNS, type Tone } from "@kinemate/schema";
import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { type Choice, Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { GLIDE } from "@/lib/glide";

/** How wide the panel is on a desk, in pixels. */
export const LOOK_WIDTH = 320;

/** Whether what you see is saved for everyone, on its way there, or only yours to try. */
export type LookState = "saved" | "saving" | "trying";

const STATE_WORDS: Record<LookState, string> = { saved: "Saved", saving: "Saving", trying: "Not saved" };

const SCENES: { value: Scene; label: string }[] = [
  { value: "studio", label: "Studio" },
  { value: "workshop", label: "Workshop" },
  { value: "warehouse", label: "Warehouse" },
  { value: "lab", label: "Lab" },
  { value: "hall", label: "Hall" },
  { value: "photo-studio", label: "Photo studio" },
];

const SUN_CHOICES: Choice<Sun>[] = [
  { value: "overhead", label: "Overhead" },
  { value: "morning", label: "Morning" },
  { value: "side", label: "Side" },
  { value: "backlit", label: "Backlit" },
];

const TONES: Choice<Tone>[] = [
  { value: "punchy", label: "Punchy" },
  { value: "natural", label: "Natural" },
];

type Props = {
  /** What someone chose. What it leaves out shows as Kinemate's own. */
  light: Light;
  onChange: (light: Light) => void;
  state: LookState;
  className?: string;
};

/**
 * The light settings beside the stage. The ready-made choices come first: a scene, a place for the
 * sun and one slider for brightness. Everything else is folded under "Advanced". Each change shows
 * on the machine at once.
 */
export function LookPanel({ light, onChange, state, className }: Props) {
  const lit = litBy(light);
  const [advanced, setAdvanced] = useState(false);
  const set = (change: Light) => onChange({ ...light, ...change });
  /** A ready-made sun stands where it stands: a direction or height set by hand goes. */
  const chooseSun = (sun: Sun) => {
    const next: Light = { ...light, sun };
    delete next.sunDirection;
    delete next.sunHeight;
    onChange(next);
  };
  const byHand = lit.sunDirection !== SUNS[lit.sun].sunDirection || lit.sunHeight !== SUNS[lit.sun].sunHeight;
  const number = (name: keyof typeof LIGHT_LIMITS, label: string, text: (value: number) => string) => (
    <Setting label={label} value={text(lit[name])}>
      <Slider label={label} value={lit[name]} {...LIGHT_LIMITS[name]} onChange={(value) => set({ [name]: value })} />
    </Setting>
  );
  const plain = (value: number) => value.toFixed(2);
  const degrees = (value: number) => `${Math.round(value)}°`;

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex h-9 shrink-0 items-center gap-2 px-3">
        <h2 className="text-sm font-semibold">Light</h2>
        <Tag className="ml-auto">
          <span role="status" aria-label="Look">
            {STATE_WORDS[state]}
          </span>
        </Tag>
      </div>
      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-3 pt-1 pb-3">
        <Group label="Scene">
          {(labelId) => (
            <RadioGroup aria-labelledby={labelId} value={lit.scene} onValueChange={(scene) => set({ scene: scene as Scene })} className="grid grid-cols-3 gap-2">
              {SCENES.map(({ value, label }) => (
                <Radio.Root key={value} value={value} className="item group flex cursor-pointer flex-col gap-1 p-1 text-center text-[11.5px] text-muted-foreground data-checked:font-medium data-checked:text-foreground">
                  <span
                    aria-hidden
                    // The tile recipe is a 24 px square: here it is a small picture, as wide as its column.
                    style={{ width: "100%", height: "auto", aspectRatio: "4 / 3", backgroundImage: `linear-gradient(${sceneTiles[value].wall} 58%, ${sceneTiles[value].floor} 58%)` }}
                    className="tile block border"
                  />
                  {label}
                </Radio.Root>
              ))}
            </RadioGroup>
          )}
        </Group>
        <Group label="Sun">{() => <Segmented<Sun | ""> label="Sun" value={byHand ? "" : lit.sun} onChange={(sun) => sun && chooseSun(sun)} choices={SUN_CHOICES} className="grid w-full grid-cols-4 *:px-1" />}</Group>
        {number("brightness", "Brightness", plain)}

        <div className="-mx-3 border-t">
          <button type="button" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)} className="focus-ring flex h-9 w-full items-center justify-between px-3 text-[13px] font-medium text-muted-foreground hover:text-foreground aria-expanded:text-foreground">
            Advanced
            <ChevronDown className={cn("size-4 transition-transform", GLIDE, !advanced && "-rotate-90")} />
          </button>
        </div>
        {advanced && (
          <div className="flex flex-col gap-4">
            {number("sunDirection", "Sun direction", degrees)}
            {number("sunHeight", "Sun height", degrees)}
            {number("sunStrength", "Sun strength", plain)}
            {number("shadowSoftness", "Shadow softness", plain)}
            <label className="flex h-8 items-center justify-between text-[13px] font-medium">
              Sun colour
              <input type="color" value={lit.sunColour} onChange={(event) => set({ sunColour: event.target.value })} className="field h-7 w-12 cursor-pointer p-0.5" />
            </label>
            {number("reflections", "Reflections", plain)}
            {number("fill", "Fill light", plain)}
            <Group label="Colours" hint="Punchy has strong contrast. Natural is softer.">
              {() => <Segmented label="Colours" value={lit.tone} onChange={(tone) => set({ tone })} choices={TONES} className="grid w-full grid-cols-2" />}
            </Group>
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 border-t py-1.5 pr-1.5 pl-3 text-xs text-muted-foreground">
        {state === "trying" ? "Only the builder can save" : "Changes save by themselves"}
        <Button variant="raised" size="sm" disabled={Object.keys(light).length === 0} onClick={() => onChange({})}>
          Reset light
        </Button>
      </div>
    </div>
  );
}

/** One setting with its name above it. */
function Group({ label, hint, children }: { label: string; hint?: string; children: (labelId: string) => ReactNode }) {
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
function Setting({ label, value, children }: { label: string; value: string; children: ReactNode }) {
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
