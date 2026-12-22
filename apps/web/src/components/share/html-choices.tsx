import type { VersionList } from "@kinemate/schema";
import { EVEN } from "@/components/look/parts";
import { Segmented } from "@/components/segmented";
import { SelectMenu } from "@/components/select-menu";
import { Switch } from "@/components/ui/switch";
import { BackgroundField, Extras, Field, VersionField } from "./fields";
import type { Share } from "./use-share";

/** What the first view's menu calls the view that shows the whole machine. */
const WHOLE = "";

/** What goes into the HTML file. A machine without motion or saved views has nothing to switch on. */
export function HtmlChoices({ share, versions }: { share: Share; versions: VersionList | undefined }) {
  const { asked, moves, views, choose, chooseOpens } = share;
  const { choices } = asked;
  /** Until the helper answered, the switch counts as useful. */
  const viewed = views === undefined || views.length > 0;
  return (
    <>
      <VersionField share={share} versions={versions} />
      <Field label="First view">
        <SelectMenu size="default" wide label="First view" value={asked.opens ?? WHOLE} onChange={(view) => chooseOpens(view || null)} disabled={!views?.length} options={[{ value: WHOLE, label: "Whole machine" }, ...(views ?? []).map(({ id, name }) => ({ value: id, label: name }))]} />
      </Field>
      <Field label="Motion">
        <Switch label="Motion" checked={choices.motion && moves} disabled={!moves} onChange={(motion) => choose({ motion })} />
      </Field>
      <Field label="Saved views">
        <Switch label="Saved views" checked={choices.views && viewed} disabled={!viewed} onChange={(views) => choose({ views })} />
      </Field>
      <Extras share={share} />
    </>
  );
}

/** How the HTML file opens and how fine it is: what most people never touch. */
export function MoreHtmlChoices({ share }: { share: Share }) {
  const { asked, moves, choose } = share;
  const { motion, plays, detail, colours } = asked.choices;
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
      <BackgroundField share={share} />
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
