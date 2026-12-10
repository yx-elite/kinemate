"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { sceneTiles } from "@kinemate/design/tokens";
import { type Light, LIGHT_LIMITS, litBy, type Scene, type Sun, SUNS, type Tone } from "@kinemate/schema";
import { type Choice, Segmented } from "@/components/segmented";
import { Slider } from "@/components/ui/slider";
import { Advanced, Group, Setting, Settings } from "./parts";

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
  /** The words at the foot: whether changes are saved. */
  note: string;
};

/**
 * The light settings. The ready-made choices come first: a scene, a place for the sun and one
 * slider for brightness. Everything else is folded under "Advanced". Each change shows on the
 * machine at once.
 */
export function LightSettings({ light, onChange, note }: Props) {
  const lit = litBy(light);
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
    <Settings note={note} reset="Reset light" chosen={light} onReset={() => onChange({})}>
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
      <Advanced>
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
      </Advanced>
    </Settings>
  );
}
