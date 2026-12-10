"use client";

import { type Backdrop, type Background, backedBy, type Scene } from "@kinemate/schema";
import { useDark } from "@/hooks/use-dark";
import { backdropOf, scenePicture } from "./backdrop";
import { ColourRow, Group, Settings, Tiles } from "./parts";

const BACKDROPS: { value: Backdrop; label: string }[] = [
  { value: "page", label: "Default" },
  { value: "studio", label: "Studio" },
  { value: "studio-grey", label: "Grey studio" },
  { value: "studio-dark", label: "Dark studio" },
  { value: "mist", label: "Mist" },
  { value: "dawn", label: "Dawn" },
  { value: "mint", label: "Mint" },
  { value: "sky", label: "Sky" },
  { value: "scene", label: "Scene" },
  { value: "colour", label: "Custom" },
];

type Props = {
  /** What someone chose. What it leaves out shows as Kinemate's own. */
  background: Background;
  onChange: (background: Background) => void;
  /** The scene that lights the machine: the "Scene" background shows its photo. */
  scene: Scene;
  /** The words at the foot: whether changes are saved. */
  note: string;
};

/**
 * The background settings: what shows behind the machine. Ready-made choices as small pictures,
 * and "Custom" for a colour of your own. Each change shows at once.
 */
export function BackgroundSettings({ background, onChange, scene, note }: Props) {
  const backed = backedBy(background);
  const dark = useDark();
  const picture = (backdrop: Backdrop) => {
    if (backdrop === "page") return { backgroundColor: "var(--fill-stage)" };
    if (backdrop === "scene") return scenePicture(scene);
    return backdropOf({ ...backed, backdrop }, dark).style!;
  };
  return (
    <Settings note={note} reset="Reset background" chosen={background} onReset={() => onChange({})}>
      <Group label="Background" hint={backed.backdrop === "scene" ? "Shows the scene chosen under Light, out of focus." : undefined}>
        {(labelId) => <Tiles labelId={labelId} value={backed.backdrop} onChange={(backdrop) => onChange({ ...background, backdrop })} choices={BACKDROPS.map((choice) => ({ ...choice, picture: picture(choice.value) }))} />}
      </Group>
      {backed.backdrop === "colour" && <ColourRow label="Colour" value={backed.colour} onChange={(colour) => onChange({ ...background, colour })} />}
    </Settings>
  );
}
