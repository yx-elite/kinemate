"use client";

import type { UpdatePreview } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { Check, Equal, PanelLeftClose } from "lucide-react";
import type { ReactNode } from "react";
import { CARD_TITLE } from "@/components/model/stage-card";
import { Tool } from "@/components/model/stage-tools";
import { RefBadge } from "@/components/motion/ref-mark";
import { Skel } from "@/components/skel";
import { DOTS, type DotState } from "@/components/status-dot";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { type Answer, answerText, becameText, type Before, DOT, isSuggested, type itemsOf, whyText } from "./compare-words";

export type Items = ReturnType<typeof itemsOf>;
/** What both lists of changes are given: the panel at the left, and the table of Side by side. */
export type ListProps = {
  from: string;
  to: string;
  before: Before;
  /** Undefined until the two files are compared. */
  preview: UpdatePreview | undefined;
  items: Items;
  chosen: string | null;
  onChoose: (key: string) => void;
  answerOf: (question: Items["questions"][number]["question"]) => Answer;
  /** What stands at the end: that the older file stays, and the button to update. */
  update: ReactNode;
};

/** The small round mark that starts a row, in a place of one width for all rows. */
const LEAD = "grid h-5 w-4 shrink-0 place-items-center";
export const Dot = ({ state }: { state: DotState }) => <span aria-hidden className={cn("size-2 rounded-full", DOTS[state])} />;

/** The number of a question, as on its pin in 3D: in the live colour while you look at it. */
export const CheckBadge = ({ n, on }: { n: number; on: boolean }) => <RefBadge n={n} className={on ? "bg-live text-on-live" : undefined} />;

/** The title of the changes, and which file became which. */
export function ChangesTitle({ from, to }: { from: string; to: string }) {
  return (
    <>
      <h2 className={cn(CARD_TITLE, "shrink-0")}>{t("compare.changes")}</h2>
      <Tag className="tabular-nums">{t("compare.fromTo", { from, to })}</Tag>
    </>
  );
}

/** The four sums of what changed, by their words, with the dot their parts have in 3D. */
export const sumsOf = ({ moved, reshaped, added, removed }: UpdatePreview["counts"]) =>
  [
    { name: t("compare.sums.moved"), dot: "busy", count: moved },
    { name: t("compare.sums.reshaped"), dot: "busy", count: reshaped },
    { name: t("compare.sums.added"), dot: "ok", count: added },
    { name: t("compare.sums.removed"), dot: "bad", count: removed },
  ] as const;

/** How many motions carry over by themselves. */
export const carriedText = ({ carried, questions }: Pick<UpdatePreview, "carried" | "questions">) => t(questions.length > 0 ? "compare.carry" : "compare.carryAll", { count: carried });

/** What stands over the answers: whether they are all the suggested ones. */
export const answersWord = ({ questions }: Items, answerOf: ListProps["answerOf"]) => t(questions.every(({ question }) => isSuggested(question, answerOf(question))) ? "compare.suggestedAnswer" : "compare.answer");

/** The head over a group of rows: what they are, how many, and a word at the right. */
export function GroupHead({ title, count, aside }: { title: string; count?: number; aside?: string }) {
  return (
    <div className="flex items-center gap-2">
      <h3 className={cn(CARD_TITLE, "text-foreground")}>{title}</h3>
      {count !== undefined && <Tag className="tabular-nums">{numberText(count)}</Tag>}
      {aside && <span className="ml-auto text-(length:--fs-note) text-muted-foreground">{aside}</span>}
    </div>
  );
}

/**
 * What changed between the two files, docked at the left of the 3D view: the sums, the questions to check with the answer
 * each has now, then every other change. A click on a row shows it in 3D. `onFold` puts the panel away.
 */
export function ChangesPanel({ from, to, before, preview, items, chosen, onChoose, answerOf, update, onFold }: ListProps & { onFold: () => void }) {
  return (
    <>
      <div className="flex h-10 shrink-0 items-center gap-2 pr-1.5 pl-3">
        <ChangesTitle from={from} to={to} />
        <span className="flex-1" />
        <Tool label={t("compare.fold")} side="bottom" render={<Button variant="quiet" size="icon-sm" onClick={onFold} />}>
          <PanelLeftClose />
        </Tool>
      </div>
      {preview ? (
        <>
          <dl className="flex shrink-0 justify-between gap-3 px-3 pt-1 pb-3">
            {sumsOf(preview.counts).map(({ name, dot, count }) => (
              <div key={name} className="flex min-w-0 flex-col-reverse gap-0.5">
                <dt className="flex items-center gap-1.5 text-(length:--fs-note) whitespace-nowrap text-muted-foreground">
                  <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", DOTS[dot])} />
                  {name}
                </dt>
                <dd className="text-lg leading-6 font-semibold tabular-nums">{numberText(count)}</dd>
              </div>
            ))}
          </dl>
          <ScrollArea fade className="flex-auto" viewportClassName="px-1.5 pb-3">
            {items.questions.length > 0 && (
              <section className="pb-4">
                <div className="px-1.5 py-1.5">
                  <GroupHead title={t("compare.toCheck")} count={items.questions.length} aside={answersWord(items, answerOf)} />
                </div>
                <ul className="flex flex-col gap-0.5">
                  {items.questions.map(({ key, at, title, question }) => (
                    <Row key={key} on={key === chosen} lead={<CheckBadge n={at} on={key === chosen} />} title={title} value={answerText(question, answerOf(question), before)} under={whyText(question, before)} onClick={() => onChoose(key)} />
                  ))}
                </ul>
                <Line icon={<Check size={14} />}>{carriedText(preview)}</Line>
              </section>
            )}
            {items.changes.length > 0 && (
              <section>
                <div className="px-1.5 py-1.5">
                  <GroupHead title={t("compare.others")} count={items.changes.length} />
                </div>
                <ul className="flex flex-col">
                  {items.changes.map(({ key, title, change }) => (
                    <Row key={key} on={key === chosen} lead={<Dot state={DOT[change.kind]} />} title={title} value={becameText(change, before)} onClick={() => onChoose(key)} />
                  ))}
                </ul>
              </section>
            )}
            {items.questions.length === 0 && <Line icon={<Check size={14} />}>{carriedText(preview)}</Line>}
            <Line quiet icon={<Equal size={14} />}>
              {t("compare.same", { count: preview.counts.same, all: numberText(preview.counts.same) })}
            </Line>
          </ScrollArea>
        </>
      ) : (
        <Loading />
      )}
      <div className="flex shrink-0 items-center gap-3 border-t px-3 py-2.5">{update}</div>
    </>
  );
}

/** One question or change: its name with its answer or what became of it at the right, and why it is asked under it. */
function Row({ on, lead, title, value, under, onClick }: { on: boolean; lead: ReactNode; title: string; value: string; under?: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" aria-pressed={on} onClick={onClick} className="item flex w-full min-w-0 items-start gap-2.5 px-1.5 py-1 text-left transition-[background-color,box-shadow]">
        <span className={LEAD}>{lead}</span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="grid min-w-0 grid-cols-[minmax(0,max-content)_minmax(92px,1fr)] items-baseline gap-3 leading-5">
            <span title={title} className="truncate text-(length:--fs-name) text-foreground">
              {title}
            </span>
            <span title={value} className="truncate text-right text-(length:--fs-row) text-muted-foreground tabular-nums">
              {value}
            </span>
          </span>
          {under && (
            <span title={under} className="truncate text-(length:--fs-row) leading-4.5 text-muted-foreground">
              {under}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/** A quiet line that lists nothing, such as how many parts are the same. */
function Line({ icon, quiet, children }: { icon: ReactNode; quiet?: boolean; children: ReactNode }) {
  return (
    <p className={cn("flex items-center gap-2.5 px-1.5 py-1.5 text-(length:--fs-row) leading-5", quiet && "text-muted-foreground")}>
      <span aria-hidden className={LEAD}>
        {icon}
      </span>
      {children}
    </p>
  );
}

/** Grey shapes where the sums and the rows will be, while the two files are compared. */
function Loading() {
  return (
    <div aria-hidden className="flex flex-auto flex-col gap-6 px-3 pt-2">
      <div className="flex justify-between">
        {[12, 88, 164, 240].map((at) => (
          <Skel key={at} at={at} className="h-9 w-13" />
        ))}
      </div>
      <div className="flex flex-col gap-4">
        {[190, 160, 210, 140, 180, 120].map((width, at) => (
          <Skel key={at} at={12} className="h-3.5" style={{ width }} />
        ))}
      </div>
    </div>
  );
}
