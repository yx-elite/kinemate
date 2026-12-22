import type { VersionList } from "@kinemate/schema";
import { EVEN } from "@/components/look/parts";
import { Segmented } from "@/components/segmented";
import { SelectMenu } from "@/components/select-menu";
import { Switch } from "@/components/ui/switch";
import { Field } from "./fields";
import type { Share } from "./use-share";

/** What the version menu calls the module as it is now. */
const CURRENT = "current";
/** What the first view's menu calls the view that shows the whole machine. */
const WHOLE = "";

/** What goes into the HTML file. A machine without motion or saved views has nothing to switch on. */
export function HtmlChoices({ share: { asked, moves, views, choose, chooseVersion, chooseOpens }, versions }: { share: Share; versions: VersionList | undefined }) {
  const { choices } = asked;
  const live = versions?.live;
  const listed = [{ value: CURRENT, label: live ? `Current, same as ${live}` : "Current" }, ...(versions?.versions ?? []).map(({ id, note }) => ({ value: id, label: note ? `${id} · ${note}` : id }))];
  /** Until the helper answered, the switch counts as useful. */
  const viewed = views === undefined || views.length > 0;
  return (
    <>
      <Field label="Version">
        <SelectMenu size="default" wide label="Version" value={asked.version ?? CURRENT} onChange={(version) => chooseVersion(version === CURRENT ? null : version)} options={listed} />
      </Field>
      <Field label="First view">
        <SelectMenu size="default" wide label="First view" value={asked.opens ?? WHOLE} onChange={(view) => chooseOpens(view || null)} disabled={!views?.length} options={[{ value: WHOLE, label: "Whole machine" }, ...(views ?? []).map(({ id, name }) => ({ value: id, label: name }))]} />
      </Field>
      <Field label="Motion">
        <Switch label="Motion" checked={choices.motion && moves} disabled={!moves} onChange={(motion) => choose({ motion })} />
      </Field>
      <Field label="Saved views">
        <Switch label="Saved views" checked={choices.views && viewed} disabled={!viewed} onChange={(views) => choose({ views })} />
      </Field>
      <Field label="Fasteners">
        <Switch label="Fasteners" checked={choices.fasteners} onChange={(fasteners) => choose({ fasteners })} />
      </Field>
      <Field label="Watermark">
        <Switch label="Watermark" checked={choices.watermark} onChange={(watermark) => choose({ watermark })} />
      </Field>
    </>
  );
}

/** How the HTML file opens and how fine it is: what most people never touch. */
export function MoreHtmlChoices({ share: { asked, moves, choose } }: { share: Share }) {
  const { motion, plays, detail, background, colours } = asked.choices;
  const played = motion && moves;
  return (
    <>
      <Field label="Plays by itself">
        <Switch label="Plays by itself" checked={plays && played} disabled={!played} onChange={(plays) => choose({ plays })} />
      </Field>
      <Field label="Detail">
        <Segmented
          size="field"
          className={EVEN}
          label="Detail"
          value={detail}
          onChange={(detail) => choose({ detail })}
          choices={[
            { value: "full", label: "Full" },
            { value: "smaller", label: "Smaller file" },
          ]}
        />
      </Field>
      <Field label="Background">
        <Segmented
          size="field"
          className={EVEN}
          label="Background"
          value={background}
          onChange={(background) => choose({ background })}
          choices={[
            { value: "look", label: "As in Look" },
            { value: "plain", label: "Plain" },
          ]}
        />
      </Field>
      <Field label="Colours">
        <SelectMenu
          size="default"
          wide
          label="Colours"
          value={colours}
          onChange={(colours) => choose({ colours })}
          options={[
            { value: "own", label: "The customer's own" },
            { value: "light", label: "Always light" },
            { value: "dark", label: "Always dark" },
          ]}
        />
      </Field>
    </>
  );
}
