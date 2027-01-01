import { liveStyle, type VersionList } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { EVEN } from "@/components/look/parts";
import { Segmented } from "@/components/segmented";
import { SelectMenu } from "@/components/select-menu";
import { Switch } from "@/components/ui/switch";
import { BackgroundField, CycleField, Extras, Field, StyleField, VersionField } from "./fields";
import { LeaveOutField } from "./leave-out-field";
import type { Share } from "./use-share";

/** What the first view's menu calls the view that shows the whole machine. */
const WHOLE = "";

/** What goes into the HTML file. A machine without motion or saved views has nothing to switch on. */
export function HtmlChoices({ share, versions }: { share: Share; versions: VersionList | undefined }) {
  const { asked, moves, views, choose, chooseOpens } = share;
  const { choices } = asked;
  const own = liveStyle(share.preview?.film.style ?? "shaded");
  /** Until the helper answered, the switch counts as useful. */
  const viewed = views === undefined || views.length > 0;
  return (
    <>
      <VersionField share={share} versions={versions} />
      <StyleField own={own} shown={choices.style === "own" ? own : choices.style} onChange={(style) => choose({ style })} />
      <Field label={t("share.html.firstView.name")}>
        <SelectMenu size="default" wide label={t("share.html.firstView.name")} value={asked.opens ?? WHOLE} onChange={(view) => chooseOpens(view || null)} disabled={!views?.length} options={[{ value: WHOLE, label: t("share.html.firstView.whole") }, ...(views ?? []).map(({ id, name }) => ({ value: id, label: name }))]} />
      </Field>
      <Field label={t("share.html.motion")}>
        <Switch label={t("share.html.motion")} checked={choices.motion && moves} disabled={!moves} onChange={(motion) => choose({ motion })} />
      </Field>
      {choices.motion && <CycleField share={share} />}
      <Field label={t("share.html.views")}>
        <Switch label={t("share.html.views")} checked={choices.views && viewed} disabled={!viewed} onChange={(views) => choose({ views })} />
      </Field>
      <Extras share={share} />
      <LeaveOutField share={share} />
    </>
  );
}

/** How the HTML file opens, its colours and how fine it is: what most people never touch. */
export function MoreHtmlChoices({ share }: { share: Share }) {
  const { asked, moves, choose } = share;
  const { motion, plays, detail, colours } = asked.choices;
  const played = motion && moves;
  return (
    <>
      <Field label={t("share.html.plays")}>
        <Switch label={t("share.html.plays")} checked={plays && played} disabled={!played} onChange={(plays) => choose({ plays })} />
      </Field>
      <BackgroundField share={share} />
      <Field label={t("share.html.colours.name")}>
        <SelectMenu
          size="default"
          wide
          label={t("share.html.colours.name")}
          value={colours}
          onChange={(colours) => choose({ colours })}
          options={[
            { value: "own", label: t("share.html.colours.own") },
            { value: "light", label: t("share.html.colours.light") },
            { value: "dark", label: t("share.html.colours.dark") },
          ]}
        />
      </Field>
      <Field label={t("share.html.detail.name")}>
        <Segmented
          className={EVEN}
          label={t("share.html.detail.name")}
          value={detail}
          onChange={(detail) => choose({ detail })}
          choices={[
            { value: "full", label: t("share.html.detail.full") },
            { value: "smaller", label: t("share.html.detail.smaller") },
          ]}
        />
      </Field>
    </>
  );
}
