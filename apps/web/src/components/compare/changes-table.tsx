"use client";

import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { SelectMenu } from "@/components/select-menu";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { answersWord, carriedText, ChangesTitle, CheckBadge, Dot, GroupHead, type ListProps, sumsOf } from "./changes-panel";
import { answerText, askedAbout, carriesMotion, changeSides, DOT, questionSides } from "./compare-words";
import { type Asked, OwnAnswer, useChoices } from "./question-answers";

/** The columns of the table: what, before, after and what it means for the motion. */
const COLUMNS = "grid grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(200px,1.1fr)] items-center gap-x-4 px-3";
/** The least width of the table: in a narrower window it moves sideways. */
const WIDTH = "min-w-[760px]";

/**
 * The changes as a table along the foot of Side by side: each question and each change with how it was, how it is now, and what
 * it means for the motion. The answers are chosen right here. A click on a row shows it in both halves.
 */
export function ChangesTable({ from, to, before, preview, items, chosen, onChoose, answerOf, asked, onOpen, update }: ListProps & { asked: (question: Asked["question"]) => Asked; /** Opens a question whose answers need more room than a cell. */ onOpen: (key: string) => void }) {
  return (
    <>
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-5 gap-y-1 border-b px-3 py-1.5">
        <div className="flex items-center gap-2">
          <ChangesTitle from={from} to={to} />
        </div>
        {preview && (
          <dl className="flex flex-wrap items-center gap-x-4 text-(length:--fs-row) text-muted-foreground tabular-nums">
            {sumsOf(preview.counts).map(({ name, dot, count }) => (
              <div key={name} className="flex items-center gap-1.5">
                <Dot state={dot} />
                <dd className="font-semibold text-foreground">{numberText(count)}</dd>
                <dt>{name}</dt>
              </div>
            ))}
            <div>{t("compare.same", { count: preview.counts.same, all: numberText(preview.counts.same) })}</div>
          </dl>
        )}
        <div className="ml-auto flex items-center gap-3">{update}</div>
      </div>
      {preview && (
        <ScrollArea fade className="flex-auto">
          <div className={cn("flex flex-col pt-2 pb-3 text-(length:--fs-row)", WIDTH)}>
            <div className={cn(COLUMNS, "h-8 text-muted-foreground")}>
              {items.questions.length > 0 ? <GroupHead title={t("compare.toCheck")} count={items.questions.length} /> : <span />}
              <span>{from}</span>
              <span>{to}</span>
              <span>{items.questions.length > 0 ? answersWord(items, answerOf) : t("compare.motion")}</span>
            </div>
            {items.questions.map(({ key, at, title, question }) => {
              const [was, is] = questionSides(question, before);
              return (
                <Row
                  key={key}
                  tall
                  on={key === chosen}
                  lead={<CheckBadge n={at} on={key === chosen} />}
                  title={title}
                  was={was}
                  is={is}
                  onClick={() => onChoose(key)}
                >
                  <AnswerCell asked={asked(question)} onOpen={() => onOpen(key)} />
                </Row>
              );
            })}
            <div className={cn(COLUMNS, "mt-2 h-8")}>
              <GroupHead title={t("compare.others")} count={items.changes.length} />
              <span className="col-start-4 flex items-center gap-2">
                <Check aria-hidden size={14} />
                {carriedText(preview)}
              </span>
            </div>
            {items.changes.map(({ key, title, change }) => {
              const [was, is] = changeSides(change, before);
              return (
                <Row key={key} on={key === chosen} lead={<Dot state={DOT[change.kind]} />} title={title} was={was} is={is} onClick={() => onChoose(key)}>
                  {change.kind !== "removed" && carriesMotion(change, before) && <span className="text-muted-foreground">{t("compare.carriesOver")}</span>}
                </Row>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </>
  );
}

/** One row. The whole row but its answer is a button that shows the change in 3D. */
function Row({ on, tall, lead, title, was, is, onClick, children }: { on: boolean; tall?: boolean; lead: ReactNode; title: string; was: string; is: string; onClick: () => void; children?: ReactNode }) {
  return (
    <div className={cn("relative px-1.5", tall && "py-px")}>
      <button type="button" aria-pressed={on} aria-label={title} onClick={onClick} className="item absolute inset-x-1.5 inset-y-px" />
      <div className={cn(COLUMNS, "pointer-events-none relative px-1.5", tall ? "h-8.5" : "h-6.5")}>
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="grid w-4 shrink-0 place-items-center">{lead}</span>
          <span title={title} className="truncate text-(length:--fs-name)">
            {title}
          </span>
        </span>
        <span title={was} className="truncate text-muted-foreground">
          {was}
        </span>
        <span title={is} className="truncate">
          {is}
        </span>
        <span className="flex min-w-0 items-center gap-2 *:[button]:pointer-events-auto">{children}</span>
      </div>
    </div>
  );
}

/** The answer of a question as a menu, with its field beside it when you set it yourself. One that takes a menu for each part opens its card instead. */
function AnswerCell({ asked, onOpen }: { asked: Asked; onOpen: () => void }) {
  const { question, before, answer, disabled } = asked;
  const { choices, chosen, take } = useChoices(asked);
  const name = askedAbout(question, before);
  if (choices.length === 0)
    return (
      <Button variant="raised" size="sm" onClick={onOpen}>
        {answerText(question, answer, before)}
      </Button>
    );
  return (
    <>
      <span className="pointer-events-auto w-52 max-w-full">
        <SelectMenu wide label={name} value={chosen?.value ?? ""} options={choices.map(({ value, label, suggested }) => ({ value, label, detail: suggested && t("compare.suggested") }))} disabled={disabled} onChange={take} />
      </span>
      {chosen?.own && (
        <span className="pointer-events-auto flex min-w-0 flex-1 items-center">
          <OwnAnswer {...asked} choice={chosen} />
        </span>
      )}
    </>
  );
}
