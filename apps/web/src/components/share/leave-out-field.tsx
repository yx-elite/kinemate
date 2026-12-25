import { numberText, t } from "@kinemate/words";
import { useState } from "react";
import { Reveal } from "@/components/reveal";
import { SelectMenu } from "@/components/select-menu";
import type { HiddenRow } from "@/components/tour/hidden-rows";
import { Button } from "@/components/ui/button";
import { shortcutText, useMac } from "@/lib/shortcuts";
import { Field } from "./fields";
import type { Share } from "./use-share";

/** How many rows of the list show before the rest is one click away. */
const LISTED = 3;

/** Which parts stay out of the HTML file, and under it their names. With nothing hidden anywhere there is nothing to choose, and the "i" says how to hide parts. */
export function LeaveOutField({ share: { leaveOut, leftOut } }: { share: Share }) {
  const mac = useMac();
  const { chosen } = leaveOut;
  // The main tour stands for nothing while it hides nothing.
  const value = chosen === "tour" && !leftOut.tour.any ? "nothing" : chosen;
  const rows = value === "nothing" ? [] : leftOut[value].rows;
  const option = (choice: "tour" | "mine") => {
    const { any, count } = leftOut[choice];
    return { value: choice, label: t(`share.leaveOut.${choice}`), detail: !any ? t("share.leaveOut.none") : count === undefined ? undefined : numberText(count), disabled: !any };
  };
  return (
    <>
      <Field label={t("share.leaveOut.name")} info={t("share.leaveOut.info", { key: shortcutText("hide", mac) })}>
        <SelectMenu size="default" wide label={t("share.leaveOut.name")} value={value} onChange={leaveOut.choose} disabled={!leftOut.tour.any && !leftOut.mine.any} options={[{ value: "nothing", label: t("share.leaveOut.nothing") }, option("tour"), option("mine")]} />
      </Field>
      <Reveal show={rows.length > 0}>
        <Names key={value} rows={rows} />
      </Reveal>
    </>
  );
}

/** The parts by name, in line with the control over them. */
function Names({ rows }: { rows: HiddenRow[] }) {
  const [all, setAll] = useState(false);
  const more = all ? 0 : rows.length - LISTED;
  return (
    <div className="ml-26 flex flex-col pt-0.5 pb-1.5 text-xs text-muted-foreground">
      <div role="list" aria-label={t("share.leaveOut.name")}>
        {(all ? rows : rows.slice(0, LISTED)).map(({ key, label, amount }) => (
          <div key={key} role="listitem" title={label} className="flex h-6 items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{label}</span>
            <span className="shrink-0 tabular-nums">{amount}</span>
          </div>
        ))}
      </div>
      {more > 0 && (
        <Button type="button" variant="link" size="sm" onClick={() => setAll(true)} className="h-6 self-start px-0 text-xs">
          {t("tour.hidden.more", { count: more })}
        </Button>
      )}
    </div>
  );
}
