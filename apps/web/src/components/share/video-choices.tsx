import type { VersionList } from "@kinemate/schema";
import { t } from "@kinemate/words";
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
      <Field label={t("share.video.shape")}>
        <Segmented
          className={`${EVEN} *:gap-1.5 tabular-nums`}
          label={t("share.video.shape")}
          value={choices.shape}
          onChange={(shape) => choose({ shape })}
          choices={[
            { value: "16:9", label: "16:9", icon: WIDE },
            { value: "9:16", label: "9:16", icon: TALL },
            { value: "1:1", label: "1:1", icon: EVEN_SIDED },
          ]}
        />
      </Field>
      <Field label={t("share.video.camera.name")}>
        <SelectMenu
          size="default"
          wide
          label={t("share.video.camera.name")}
          value={camera}
          onChange={chooseCamera}
          options={[{ value: TOUR, label: t("share.video.camera.tour") }, ...(share.moves ? [{ value: START, label: t("share.video.camera.start") }, ...views.map(({ id, name }) => ({ value: id, label: name }))] : [])]}
        />
      </Field>
      {camera === TOUR ? (
        <>
          <Field label={t("share.video.speed.name")}>
            <Segmented
              className={EVEN}
              label={t("share.video.speed.name")}
              value={choices.speed}
              onChange={(speed) => choose({ speed })}
              choices={[
                { value: "slow", label: t("share.video.speed.slow") },
                { value: "normal", label: t("share.video.speed.normal") },
                { value: "fast", label: t("share.video.speed.fast") },
              ]}
            />
          </Field>
          <Field label={t("share.video.skips.name")}>
            <Switch label={t("share.video.skips.whole")} checked={choices.skips} onChange={(skips) => choose({ skips })} />
            <span className="ml-3 text-xs leading-tight text-muted-foreground">{t("share.video.skips.about")}</span>
          </Field>
        </>
      ) : (
        <Field label={t("share.video.length.name")}>
          <Segmented
            className={EVEN}
            label={t("share.video.length.name")}
            value={choices.cycles}
            onChange={(cycles) => choose({ cycles })}
            choices={[
              { value: "1", label: t("share.video.length.cycles", { count: 1 }) },
              { value: "2", label: t("share.video.length.cycles", { count: 2 }) },
              { value: "3", label: t("share.video.length.cycles", { count: 3 }) },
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
      <Field label={t("share.video.quality")}>
        <Segmented
          className={EVEN}
          label={t("share.video.quality")}
          value={choices.quality}
          onChange={(quality) => choose({ quality })}
          choices={[
            { value: "1080", label: "1080p" },
            { value: "2160", label: "4K" },
          ]}
        />
      </Field>
      <Field label={t("share.video.frameRate")}>
        <Segmented
          className={`${EVEN} tabular-nums`}
          label={t("share.video.frameRate")}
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
      <Field label={t("share.video.colours.name")}>
        <Segmented
          className={EVEN}
          label={t("share.video.colours.name")}
          value={choices.colours === "own" ? own : choices.colours}
          onChange={(colours) => choose({ colours: colours === own ? "own" : colours })}
          choices={[
            { value: "light", label: t("share.video.colours.light") },
            { value: "dark", label: t("share.video.colours.dark") },
          ]}
        />
      </Field>
    </>
  );
}
