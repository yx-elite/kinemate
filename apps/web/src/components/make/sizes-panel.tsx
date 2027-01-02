"use client";

import type { MakeState } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { CircleAlert } from "lucide-react";
import { useEffect, useEffectEvent } from "react";
import { useKept } from "@/hooks/use-kept";
import { Group } from "./group";
import { SizeRow, withUnit } from "./size-row";
import type { Broken } from "./sizes-live";
import type { SizesShown } from "./use-sizes";

type Plan = NonNullable<MakeState["plan"]>;
type Size = Plan["sizes"][number];
/** At most this many lines say what a size breaks. */
const LINES = 3;

/** The sizes you can pull: first those that shape the part you chose, then the others, and what follows from them. */
export function SizesPanel({ plan, worked, sizes, chosen, disabled, onChoose }: { plan: Plan; /** Every size as it is now, the worked-out ones too. */ worked: Record<string, number> | undefined; sizes: SizesShown; chosen: { name: string; uses: readonly string[] } | null; disabled: boolean; onChoose: (part: string) => void }) {
  const [used, setUsed] = useKept("km-design-sizes");
  const { about, broken } = sizes;
  const learnt = useEffectEvent(() => setUsed("yes"));
  useEffect(() => {
    if (about) learnt();
  }, [about]);
  const shaping = plan.sizes.filter(({ name }) => chosen?.uses.includes(name));
  const others = plan.sizes.filter((size) => !shaping.includes(size));
  const row = (size: Size) => (
    <SizeRow key={size.name} size={size} value={sizes.values[size.name] ?? size.value} says={`${size.why} (${withUnit(`${numberText(size.min)} – ${numberText(size.max)}`, size.unit)})`} disabled={disabled} onSet={sizes.set}>
      {about?.name === size.name && (
        <div className="flex flex-col gap-0.5 pb-1 text-(length:--fs-note) leading-4">
          {about.refused && <Wrong>{t("make.cantTake")}</Wrong>}
          {about.took !== null && <p className="text-muted-foreground">{t("make.sizes.took", { size: withUnit(numberText(about.took), size.unit) })}</p>}
          {about.swaps.slice(0, 1).map(({ now }) => (
            <p key={now} className="text-muted-foreground">
              {t("make.sizes.becomes", { name: now })}
            </p>
          ))}
          {broken.slice(0, LINES).map((one) => (
            <Wrong key={`${one.kind} ${one.about}`} onClick={one.kind === "sum" ? undefined : () => onChoose(one.about)}>
              {wordsOf(one)}
            </Wrong>
          ))}
        </div>
      )}
    </SizeRow>
  );
  const list = (all: readonly Size[]) => <ul className="card-fields flex flex-col gap-1">{all.map(row)}</ul>;
  return (
    <>
      {!used && !disabled && <p className="text-muted-foreground">{t("make.sizes.hint")}</p>}
      {shaping.length > 0 && (
        <Group title={t("make.sizes.of", { part: chosen!.name })}>{list(shaping)}</Group>
      )}
      {others.length > 0 && (
        <Group title={shaping.length > 0 ? t("make.sizes.others") : t("make.plan.youCanChange")}>{list(others)}</Group>
      )}
      {plan.derived.length > 0 && (
        <Group title={t("make.plan.workedOut")}>
          <ul className="flex flex-col gap-1">
            {plan.derived.map((size) => (
              <li key={size.name} data-says={String(size.is)} className="flex gap-3">
                <span className="min-w-0 flex-1 truncate">{size.label}</span>
                <span className="text-muted-foreground tabular-nums">{worked?.[size.name] === undefined ? "–" : withUnit(numberText(worked[size.name]!, 2), size.unit)}</span>
              </li>
            ))}
          </ul>
        </Group>
      )}
      {plan.notes.length > 0 && (
        <Group title={t("make.plan.notes")}>
          <ul className="flex list-disc flex-col gap-1 pl-4 leading-4.5">
            {plan.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </Group>
      )}
    </>
  );
}

const wordsOf = (one: Broken) => (one.kind === "clash" ? t("make.sizes.clash", { a: one.a, b: one.b }) : one.kind === "holes" ? t("make.sizes.holes", { part: one.a }) : one.must ? t("make.sizes.sum", { name: one.a, must: one.must }) : one.a);

/** One thing that is wrong now, in one line. */
function Wrong({ children, onClick }: { children: string; onClick?: () => void }) {
  const line = (
    <>
      <CircleAlert aria-hidden size={12} className="mt-0.5 shrink-0 text-destructive" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} className="card-row -mx-1.5 flex w-[calc(100%+12px)] cursor-pointer gap-1.5 px-1.5 text-left">
      {line}
    </button>
  ) : (
    <p className="flex gap-1.5">{line}</p>
  );
}
