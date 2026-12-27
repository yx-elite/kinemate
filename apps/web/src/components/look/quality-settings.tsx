"use client";

import { gradedBy, type Preset, type Quality, SHADOW_DETAILS, SHARPNESSES } from "@kinemate/schema";
import type { Drawn } from "@kinemate/viewer";
import { numberText, t } from "@kinemate/words";
import { type Choice, Segmented } from "@/components/segmented";
import { Switch } from "@/components/ui/switch";
import { Advanced, EVEN, Group, Row, Settings, type LookState } from "./parts";

const presets = (): Choice<Preset>[] => (["automatic", "standard", "high", "ultra"] as const).map((value) => ({ value, label: t(`look.quality.levels.${value}`) }));

/** A list of numbers as choices: a segmented choice holds text. */
const numbers = <T extends number>(values: readonly T[], text: (value: T) => string): Choice<string>[] => values.map((value) => ({ value: String(value), label: text(value) }));
const sharpnesses = () => numbers(SHARPNESSES, (value) => `${numberText(value, 2)}×`);
const SHADOW_CHOICES = numbers(SHADOW_DETAILS, String);

type Props = {
  /** What someone chose. What it leaves out shows as Kinemate's own. */
  quality: Quality;
  onChange: (quality: Quality) => void;
  /** How the picture is drawn now, once the 3D view has said so. */
  drawn?: Drawn;
  /** Whether changes are saved, for the foot. */
  state: LookState;
};

/**
 * The quality settings. A ready-made level comes first, with what the picture is drawn at now.
 * Then the floor's shadow. The floor grid lives in Display on the stage. Sharpness and shadow detail are folded under "Advanced".
 * What the visual style has no use for doesn't show: an outline has no shadow, and only the shaded style draws more pixels than the screen has.
 */
export function QualitySettings({ quality, onChange, drawn, state }: Props) {
  const graded = gradedBy(quality, drawn?.lowered);
  const style = drawn?.style ?? "shaded";
  const set = (change: Quality) => onChange({ ...quality, ...change });
  /** A ready-made level draws what it draws: a sharpness or shadow detail set by hand goes. */
  const choosePreset = (preset: Preset) => {
    const next: Quality = { ...quality, preset };
    delete next.sharpness;
    delete next.shadowDetail;
    onChange(next);
  };

  return (
    <Settings state={state} reset={t("look.quality.reset")} chosen={quality} onReset={() => onChange({})}>
      <Group label={t("look.quality.title")} info={<span role="status" aria-label={t("look.quality.drawnAt")}>{drawnWords(graded.preset, drawn)}</span>}>
        {() => <Segmented size="sm" label={t("look.quality.title")} value={graded.preset} onChange={choosePreset} choices={presets()} className={EVEN} />}
      </Group>
      {style !== "outline" && (
        <>
          <Row label={t("look.quality.floorShadow")}>
            <Switch label={t("look.quality.floorShadow")} checked={graded.floorShadow} onChange={(floorShadow) => set({ floorShadow })} />
          </Row>
          <Advanced>
            {style === "shaded" && (
              <Group label={t("look.quality.sharpness")}>
                {() => <Segmented size="sm" label={t("look.quality.sharpness")} value={String(graded.sharpness)} onChange={(value) => set({ sharpness: Number(value) as Quality["sharpness"] })} choices={sharpnesses()} className={EVEN} />}
              </Group>
            )}
            <Group label={t("look.quality.shadowDetail")}>
              {() => <Segmented size="sm" label={t("look.quality.shadowDetail")} value={String(graded.shadowDetail)} onChange={(value) => set({ shadowDetail: Number(value) as Quality["shadowDetail"] })} choices={SHADOW_CHOICES} className={EVEN} />}
            </Group>
          </Advanced>
        </>
      )}
    </Settings>
  );
}

/** What the picture is drawn at now, in words. */
function drawnWords(preset: Preset, drawn: Drawn | undefined) {
  if (drawn?.plain) return t("look.quality.noChip");
  if (!drawn) return t("look.quality.lowers");
  const level = t(`look.quality.levels.${drawn.level}`);
  if (drawn.lowered) return t("look.quality.nowLowered", { level });
  return t(preset === "automatic" ? "look.quality.nowLowers" : "look.quality.now", { level });
}
