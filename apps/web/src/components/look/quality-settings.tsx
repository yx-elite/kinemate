"use client";

import { gradedBy, type Level, type Preset, type Quality, SHADOW_DETAILS, SHARPNESSES } from "@kinemate/schema";
import type { Drawn } from "@kinemate/viewer";
import { type Choice, Segmented } from "@/components/segmented";
import { Switch } from "@/components/ui/switch";
import { Advanced, EVEN, Group, Row, Settings } from "./parts";

const PRESETS: Choice<Preset>[] = [
  { value: "automatic", label: "Automatic" },
  { value: "standard", label: "Standard" },
  { value: "high", label: "High" },
  { value: "ultra", label: "Ultra" },
];

const LEVEL_WORDS: Record<Level, string> = { standard: "Standard", high: "High", ultra: "Ultra" };

/** A list of numbers as choices: a segmented choice holds text. */
const numbers = <T extends number>(values: readonly T[], text: (value: T) => string): Choice<string>[] => values.map((value) => ({ value: String(value), label: text(value) }));
const SHARPNESS_CHOICES = numbers(SHARPNESSES, (value) => `${value}×`);
const SHADOW_CHOICES = numbers(SHADOW_DETAILS, String);

type Props = {
  /** What someone chose. What it leaves out shows as Kinemate's own. */
  quality: Quality;
  onChange: (quality: Quality) => void;
  /** How the picture is drawn now, once the 3D view has said so. */
  drawn?: Drawn;
  /** The floor grid, which each browser remembers for itself. */
  grid: boolean;
  onGrid: (on: boolean) => void;
  /** The words at the foot: whether changes are saved. */
  note: string;
};

/**
 * The quality settings. A ready-made level comes first, with what the picture is drawn at now.
 * Then the floor's grid and shadow. Sharpness and shadow detail are folded under "Advanced".
 */
export function QualitySettings({ quality, onChange, drawn, grid, onGrid, note }: Props) {
  const graded = gradedBy(quality, drawn?.lowered);
  const set = (change: Quality) => onChange({ ...quality, ...change });
  /** A ready-made level draws what it draws: a sharpness or shadow detail set by hand goes. */
  const choosePreset = (preset: Preset) => {
    const next: Quality = { ...quality, preset };
    delete next.sharpness;
    delete next.shadowDetail;
    onChange(next);
  };

  return (
    <Settings note={note} reset="Reset quality" chosen={quality} onReset={() => onChange({})}>
      <Group label="Quality" info={<span role="status" aria-label="Drawn at">{drawnWords(graded.preset, drawn)}</span>}>
        {() => <Segmented label="Quality" value={graded.preset} onChange={choosePreset} choices={PRESETS} className={EVEN} />}
      </Group>
      <div className="flex flex-col gap-1">
        <Row label="Floor grid">
          <Switch label="Floor grid" checked={grid} onChange={onGrid} />
        </Row>
        <Row label="Shadow on the floor">
          <Switch label="Shadow on the floor" checked={graded.floorShadow} onChange={(floorShadow) => set({ floorShadow })} />
        </Row>
      </div>
      <Advanced>
        <Group label="Sharpness">
          {() => <Segmented label="Sharpness" value={String(graded.sharpness)} onChange={(value) => set({ sharpness: Number(value) as Quality["sharpness"] })} choices={SHARPNESS_CHOICES} className={EVEN} />}
        </Group>
        <Group label="Shadow detail">
          {() => <Segmented label="Shadow detail" value={String(graded.shadowDetail)} onChange={(value) => set({ shadowDetail: Number(value) as Quality["shadowDetail"] })} choices={SHADOW_CHOICES} className={EVEN} />}
        </Group>
      </Advanced>
    </Settings>
  );
}

/** What the picture is drawn at now, in words. */
function drawnWords(preset: Preset, drawn: Drawn | undefined) {
  if (drawn?.plain) return "No graphics chip: no shadows or reflections.";
  if (!drawn) return "Lowers itself when the view gets slow.";
  if (drawn.lowered) return `Now: ${LEVEL_WORDS[drawn.level]}. Lowered because the view was slow.`;
  return preset === "automatic" ? `Now: ${LEVEL_WORDS[drawn.level]}. Lowers itself when the view gets slow.` : `Now: ${LEVEL_WORDS[drawn.level]}.`;
}

/** One switch with its name before it. */
