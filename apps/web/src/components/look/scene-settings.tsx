"use client";

import { type Backdrop, type Background, backedBy, type Light, LIGHT_LIMITS, litBy, type Sun, SUNS, type Tone } from "@kinemate/schema";
import { ChevronRight } from "lucide-react";
import { type Choice, Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { useDark } from "@/hooks/use-dark";
import { BACKDROP_TILES, LIGHT_TILES, SCENE_NAMES, tilePicture } from "./backdrop";
import { FactorySettings } from "./factory-settings";
import { Advanced, ColourInput, ColourRow, EVEN, Group, Setting, Settings, type TileChoice, Tiles } from "./parts";

const ROOMS = SCENE_NAMES.map(({ value, label }) => ({ value, label, picture: tilePicture(LIGHT_TILES[value]) }));

const BACKDROPS: { value: Backdrop; label: string }[] = [
  { value: "page", label: "Default" },
  { value: "studio", label: "Studio" },
  { value: "studio-soft", label: "Soft studio" },
  { value: "studio-dark", label: "Dark studio" },
  { value: "studio-dark-soft", label: "Soft dark" },
  { value: "factory", label: "Factory" },
  { value: "scene", label: "Room" },
  { value: "colour", label: "Custom" },
];

const SUN_CHOICES: Choice<Sun>[] = [
  { value: "overhead", label: "Top" },
  { value: "morning", label: "Low" },
  { value: "side", label: "Side" },
  { value: "backlit", label: "Back" },
];

const TONES: Choice<Tone>[] = [
  { value: "punchy", label: "Punchy" },
  { value: "natural", label: "Natural" },
];

type Props = {
  /** What someone chose for the light and the background. What they leave out shows as Kinemate's own. */
  light: Light;
  onLight: (light: Light) => void;
  background: Background;
  onBackground: (background: Background) => void;
  /** Whether the factory's own page shows in place of the scene's settings, and a way to change that. */
  factoryOpen: boolean;
  onFactoryOpen: (open: boolean) => void;
  /** The words at the foot: whether changes are saved. */
  note: string;
};

/**
 * The scene around the machine: what stands behind it, the room that lights it, the sun and the
 * brightness. Everything else about the light is folded under "Advanced". Each change shows at once.
 */
export function SceneSettings({ light, onLight, background, onBackground, factoryOpen, onFactoryOpen, note }: Props) {
  const lit = litBy(light);
  const backed = backedBy(background);
  const dark = useDark();
  const set = (change: Light) => onLight({ ...light, ...change });
  /** A ready-made sun stands where it stands: a direction or height set by hand goes. */
  const chooseSun = (sun: Sun) => {
    const next: Light = { ...light, sun };
    delete next.sunDirection;
    delete next.sunHeight;
    onLight(next);
  };
  const byHand = lit.sunDirection !== SUNS[lit.sun].sunDirection || lit.sunHeight !== SUNS[lit.sun].sunHeight;
  const number = (name: keyof typeof LIGHT_LIMITS, label: string, text: (value: number) => string) => (
    <Setting label={label} value={text(lit[name])}>
      <Slider label={label} value={lit[name]} {...LIGHT_LIMITS[name]} onChange={(value) => set({ [name]: value })} />
    </Setting>
  );
  const plain = (value: number) => value.toFixed(2);
  const degrees = (value: number) => `${Math.round(value)}°`;
  const backdrops: TileChoice<Backdrop>[] = BACKDROPS.map(({ value, label }) => ({
    value,
    label,
    picture: tilePicture(BACKDROP_TILES[value][dark ? "dark" : "light"]),
  }));

  /** The chosen background's own settings, on the Background row, so choosing one never pushes the rows below down. */
  const backgroundAction = () => {
    if (backed.backdrop === "colour") return <ColourInput label="Colour" value={backed.colour} onChange={(colour) => onBackground({ ...background, colour })} className="-my-1 w-10" />;
    if (backed.backdrop !== "factory") return null;
    return (
      <Button variant="link" size="sm" className="-my-1 -mr-2 pr-2" onClick={() => onFactoryOpen(true)}>
        Factory settings
        <ChevronRight />
      </Button>
    );
  };

  if (factoryOpen && backed.backdrop === "factory") {
    return <FactorySettings factory={backed.factory ?? {}} onChange={(factory) => onBackground({ ...background, factory })} onBack={() => onFactoryOpen(false)} note={note} />;
  }

  return (
    <Settings
      note={note}
      reset="Reset scene"
      chosen={{ ...light, ...background }}
      onReset={() => {
        onLight({});
        onBackground({});
      }}
    >
      <Group label="Background" info="What stands behind the machine." action={backgroundAction()}>
        {(labelId) => <Tiles labelId={labelId} value={backed.backdrop} onChange={(backdrop) => onBackground({ ...background, backdrop })} choices={backdrops} />}
      </Group>
      <Group label="Lighting" info="The room that lights the machine.">
        {(labelId) => <Tiles labelId={labelId} value={lit.scene} onChange={(scene) => set({ scene })} choices={ROOMS} round />}
      </Group>
      <Group label="Main light">{() => <Segmented<Sun | ""> label="Main light" value={byHand ? "" : lit.sun} onChange={(sun) => sun && chooseSun(sun)} choices={SUN_CHOICES} className={EVEN} />}</Group>
      {number("brightness", "Brightness", plain)}
      <Advanced>
        {number("sunDirection", "Light direction", degrees)}
        {number("sunHeight", "Light height", degrees)}
        {number("sunStrength", "Light strength", plain)}
        {number("shadowSoftness", "Shadow softness", plain)}
        <ColourRow label="Light colour" value={lit.sunColour} onChange={(sunColour) => set({ sunColour })} />
        {number("reflections", "Reflections", plain)}
        {number("fill", "Fill light", plain)}
        <Group label="Colours" info="Punchy has more contrast.">
          {() => <Segmented label="Colours" value={lit.tone} onChange={(tone) => set({ tone })} choices={TONES} className={EVEN} />}
        </Group>
      </Advanced>
    </Settings>
  );
}
