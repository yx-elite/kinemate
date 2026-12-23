import type { VersionList } from "@kinemate/schema";
import { RectangleHorizontal, RectangleVertical, Square } from "lucide-react";
import { EVEN } from "@/components/look/parts";
import { Segmented } from "@/components/segmented";
import { SelectMenu } from "@/components/select-menu";
import { still } from "@/components/still-icon";
import { Switch } from "@/components/ui/switch";
import { useDark } from "@/hooks/use-dark";
import { BackgroundField, Extras, Field, VersionField } from "./fields";
import { START, TOUR } from "./film-preview";
import type { Share } from "./use-share";
import type { Video } from "./use-video";

const [WIDE, TALL, EVEN_SIDED] = [RectangleHorizontal, RectangleVertical, Square].map((icon) => still(icon));

/** What the video shows. A tour has a speed and may skip what no shot shows, and a camera that stands still films whole cycles. */
export function VideoChoices({ share, video, versions }: { share: Share; video: Video; versions: VersionList | undefined }) {
  const { choices, camera, views, choose, chooseCamera } = video;
  return (
    <>
      <VersionField share={share} versions={versions} />
      <Field label="Shape">
        <Segmented
          size="field"
          className={`${EVEN} *:gap-1.5 tabular-nums`}
          label="Shape"
          value={choices.shape}
          onChange={(shape) => choose({ shape })}
          choices={[
            { value: "16:9", label: "16:9", icon: WIDE },
            { value: "9:16", label: "9:16", icon: TALL },
            { value: "1:1", label: "1:1", icon: EVEN_SIDED },
          ]}
        />
      </Field>
      <Field label="Camera">
        <SelectMenu
          size="default"
          wide
          label="Camera"
          value={camera}
          onChange={chooseCamera}
          options={[{ value: TOUR, label: "Showcase tour" }, ...(share.moves ? [{ value: START, label: "Start view" }, ...views.map(({ id, name }) => ({ value: id, label: name }))] : [])]}
        />
      </Field>
      {camera === TOUR ? (
        <>
          <Field label="Tour speed">
            <Segmented
              size="field"
              className={EVEN}
              label="Tour speed"
              value={choices.speed}
              onChange={(speed) => choose({ speed })}
              choices={[
                { value: "slow", label: "Slow" },
                { value: "normal", label: "Normal" },
                { value: "fast", label: "Fast" },
              ]}
            />
          </Field>
          <Field label="Skip gaps">
            <Switch label="Skip parts with no shot" checked={choices.skips} onChange={(skips) => choose({ skips })} />
            <span className="ml-3 truncate text-xs text-muted-foreground">Leaves out parts with no shot</span>
          </Field>
        </>
      ) : (
        <Field label="Length">
          <Segmented
            size="field"
            className={EVEN}
            label="Length"
            value={choices.cycles}
            onChange={(cycles) => choose({ cycles })}
            choices={[
              { value: "1", label: "1 cycle" },
              { value: "2", label: "2 cycles" },
              { value: "3", label: "3 cycles" },
            ]}
          />
        </Field>
      )}
      <Extras share={share} />
    </>
  );
}

/** How fine the video is, and its colours: what most people never touch. */
export function MoreVideoChoices({ share, video: { choices, choose } }: { share: Share; video: Video }) {
  const own = useDark() ? "dark" : "light";
  return (
    <>
      <Field label="Quality">
        <Segmented
          size="field"
          className={EVEN}
          label="Quality"
          value={choices.quality}
          onChange={(quality) => choose({ quality })}
          choices={[
            { value: "1080", label: "1080p" },
            { value: "2160", label: "4K" },
          ]}
        />
      </Field>
      <Field label="Frame rate">
        <Segmented
          size="field"
          className={`${EVEN} tabular-nums`}
          label="Frame rate"
          value={choices.frames}
          onChange={(frames) => choose({ frames })}
          choices={[
            { value: "24", label: "24" },
            { value: "30", label: "30" },
            { value: "60", label: "60" },
            { value: "120", label: "120" },
          ]}
        />
      </Field>
      <BackgroundField share={share} />
      <Field label="Colours">
        <Segmented
          size="field"
          className={EVEN}
          label="Colours"
          value={choices.colours === "own" ? own : choices.colours}
          onChange={(colours) => choose({ colours: colours === own ? "own" : colours })}
          choices={[
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
        />
      </Field>
    </>
  );
}
