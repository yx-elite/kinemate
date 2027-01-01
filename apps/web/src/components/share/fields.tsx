import { LiveStyle, type StyleChoice, type VersionList, VisualStyle, type VideoStyleChoice } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import type { ReactNode } from "react";
import { EVEN, Info } from "@/components/look/parts";
import { Segmented } from "@/components/segmented";
import { SelectMenu } from "@/components/select-menu";
import { Switch } from "@/components/ui/switch";
import type { Share } from "./use-share";

/** One setting: its name, with an "i" for what it means when `info` says, and its control, which ends at the right edge that every row shares. 40 px, with a control of 32 px or less. */
export function Field({ label, info, children }: { label: string; info?: string; children: ReactNode }) {
  return (
    <div className={cn("grid h-10 items-center text-[13px]", info ? "grid-cols-[minmax(6.5rem,auto)_minmax(0,1fr)]" : "grid-cols-[6.5rem_minmax(0,1fr)]")}>
      <span className="flex items-center gap-1 pr-2 leading-tight font-medium">
        {label}
        {info && <Info label={label}>{info}</Info>}
      </span>
      <div className="flex min-w-0 items-center justify-end">{children}</div>
    </div>
  );
}

/** What the version menu calls the module as it is now. */
const CURRENT = "current";

/** Which version of the machine goes out. */
export function VersionField({ share: { asked, chooseVersion }, versions }: { share: Share; versions: VersionList | undefined }) {
  const live = versions?.live;
  const listed = [{ value: CURRENT, label: live ? t("share.version.currentSameAs", { version: live }) : t("share.version.current") }, ...(versions?.versions ?? []).map(({ id, note }) => ({ value: id, label: note ? `${id} · ${note}` : id }))];
  return (
    <Field label={t("share.version.name")}>
      <SelectMenu size="default" wide label={t("share.version.name")} value={asked.version ?? CURRENT} onChange={(version) => chooseVersion(version === CURRENT ? null : version)} options={listed} />
    </Field>
  );
}

/** What the cycle menu calls all of them. */
const ALL = "all";

/** Which cycle goes out: all of them in an HTML file, with a switch on its page, or one. A `video` shows one. Not there for a module with one cycle, unless the chosen one was deleted: then you choose again. */
export function CycleField({ share: { asked, cycles, cycleGone, chooseCycle }, video = false }: { share: Share; video?: boolean }) {
  if (cycles.length < 2 && !cycleGone) return null;
  const listed = cycles.map(({ id, name }) => ({ value: id, label: name }));
  const gone = cycleGone ? [{ value: asked.cycle!, label: t("share.cycle.deleted"), disabled: true }] : [];
  const all = video || cycles.length < 2 ? [] : [{ value: ALL, label: t("share.cycle.all", { count: cycles.length }), note: t("share.cycle.names") }];
  return (
    <Field label={t("share.cycle.name")}>
      <SelectMenu size="default" wide label={t("share.cycle.name")} value={asked.cycle ?? (video ? cycles[0]!.id : ALL)} onChange={(next) => chooseCycle(next === ALL ? undefined : next)} options={[...gone, ...all, ...listed]} />
    </Field>
  );
}

/** Shared style menu used by both HTML (live styles only) and Video (with Ray traced). */
function StyleMenu<S extends VisualStyle>({ values, own, shown, onChange, disabled, noRays }: { values: readonly S[]; own: S; shown: S; onChange: (style: S | "own") => void; disabled?: boolean; noRays?: boolean }) {
  return (
    <Field label={t("look.scene.style")}>
      <SelectMenu
        size="default"
        wide
        label={t("look.scene.style")}
        value={shown}
        onChange={(next) => onChange(next === own ? "own" : next)}
        disabled={disabled}
        options={values.map((value) => ({
          value,
          label: t(`look.scene.styles.${value as VisualStyle}`),
          ...(value === own && !(value === "raytraced" && noRays) && { detail: t("share.ownStyle") }),
          ...(value === "raytraced" && noRays && { disabled: true, note: t("share.video.raysNoChip") }),
        }))}
      />
    </Field>
  );
}

/** How the machine is drawn for an HTML file. The Look page's style, `own`, is marked: it is the one you get until you choose another. */
export const StyleField = (props: { own: LiveStyle; shown: LiveStyle; onChange: (style: StyleChoice) => void; disabled?: boolean }) => <StyleMenu values={LiveStyle.options} {...props} />;

/** How a video is drawn, including Ray traced. Off with its reason when this computer can't trace. */
export const VideoStyleField = (props: { own: VisualStyle; shown: VisualStyle; onChange: (style: VideoStyleChoice) => void; disabled?: boolean; noRays?: boolean }) => <StyleMenu values={VisualStyle.options} {...props} />;

/** The switches every format has, as one choice for all of them. */
export function Extras({ share: { asked, choose } }: { share: Share }) {
  const { fasteners, watermark } = asked.choices;
  return (
    <>
      <Field label={t("share.fasteners")}>
        <Switch label={t("share.fasteners")} checked={fasteners} onChange={(fasteners) => choose({ fasteners })} />
      </Field>
      <Field label={t("share.watermark")}>
        <Switch label={t("share.watermark")} checked={watermark} onChange={(watermark) => choose({ watermark })} />
      </Field>
    </>
  );
}

/** What stands behind the machine, also one choice for every format. */
export const BackgroundField = ({ share: { asked, choose } }: { share: Share }) => (
  <Field label={t("share.background.name")}>
    <Segmented
      className={EVEN}
      label={t("share.background.name")}
      value={asked.choices.background}
      onChange={(background) => choose({ background })}
      choices={[
        { value: "look", label: t("share.background.look") },
        { value: "plain", label: t("share.background.plain") },
      ]}
    />
  </Field>
);
