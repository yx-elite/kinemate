"use client";

import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { Check } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { SelectMenu } from "@/components/select-menu";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { carriedText, ChangesTitle, CheckBadge, Dot, GroupHead, Kinds, type ListProps, SameLine } from "./changes-panel";
import { answerText, askedAbout, becameText, type Before, carriesMotion, DOT, questionFacts, turnOf, whyText } from "./compare-words";
import { type Asked, OwnAnswer, useChoices } from "./question-answers";

/** The columns of the table: what, what became of it, how many parts, and what it means for the motion. */
const COLUMNS = "grid grid-cols-[minmax(0,1.15fr)_minmax(0,1.6fr)_64px_minmax(232px,0.9fr)] items-center gap-x-5 px-3";
/** The least width that leaves every column its words. A narrower window scrolls it sideways. */
const WIDTH = "min-w-[700px]";

/** The changes under Side by side: one line to each question and each change, with the answers in the last column. `onOpen` shows one in its card. */
export function ChangesTable({ fromTo, list, asked, onOpen }: { fromTo: string | null; list: ListProps | null; asked: (question: Asked["question"]) => Asked; onOpen: (key: string) => void }) {
  return (
    <>
      {/* All in one row where that fits. In a narrower window the sums get a row of their own, and on a phone they go. */}
      <div className="@container/head shrink-0 border-b">
        <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 py-1.5 pr-2 pl-3">
          <div className="flex items-center gap-2">
            <ChangesTitle fromTo={fromTo} tag="@max-[460px]/head:hidden" />
          </div>
          {list && (
            <>
              <div className="order-last -ml-2 basis-full @max-[640px]/head:hidden @min-[860px]/head:order-none @min-[860px]/head:ml-0 @min-[860px]/head:basis-auto">
                <Kinds row {...list} />
              </div>
              <div className="ml-auto text-(length:--fs-row) whitespace-nowrap text-muted-foreground">
                <SameLine {...list} />
              </div>
            </>
          )}
        </div>
      </div>
      {list && (
        <ScrollArea fade className="flex-auto">
          <div className={cn("flex flex-col pt-1 pb-2 text-(length:--fs-row)", WIDTH)}>
            <Rows {...list} asked={asked} onOpen={onOpen} />
          </div>
        </ScrollArea>
      )}
    </>
  );
}

function Rows({ before, preview, items, chosen, onChoose, asked, onOpen }: ListProps & { asked: (question: Asked["question"]) => Asked; onOpen: (key: string) => void }) {
  const updates = "questions" in preview;
  return (
    <>
      <div className={cn(COLUMNS, "h-7 text-muted-foreground")}>
        {updates ? <GroupHead title={t("compare.toCheck")} count={items.questions.length} /> : <span>{t("compare.facts.name")}</span>}
        <span>{t("compare.facts.change")}</span>
        <span className="text-right">{t("compare.facts.parts")}</span>
        {updates && <span>{t("compare.motion")}</span>}
      </div>
      {items.questions.map(({ key, at, title, question }) => (
        <Row key={key} tall on={key === chosen} lead={<CheckBadge n={at} on={key === chosen} />} title={title} parts={"parts" in question ? question.parts.length : null} what={askedFor(question, before)} onClick={() => onChoose(key)}>
          <AnswerCell asked={asked(question)} onOpen={() => onOpen(key)} />
        </Row>
      ))}
      {updates && (
        <div className={cn(COLUMNS, "mt-1 h-7 text-muted-foreground")}>
          <GroupHead title={t("compare.others")} count={items.changes.length} />
          <span className="col-start-4 flex items-center gap-1.5">
            <Check aria-hidden size={13} />
            <span>{carriedText(preview)}</span>
          </span>
        </div>
      )}
      {items.changes.map(({ key, title, change }) => {
        const turn = turnOf(change);
        return (
          <Row key={key} on={key === chosen} lead={<Dot state={DOT[change.kind]} />} title={title} parts={change.parts} what={turn ? [turn] : becameText(change, before)} onClick={() => onChoose(key)}>
            {change.kind !== "removed" && carriesMotion(change, before) && <span className="text-muted-foreground">{t("compare.carriesOver")}</span>}
          </Row>
        );
      })}
    </>
  );
}

/** What was and what is: "DFM-32-50 → DFM-32-100". `name` says of what, where the line is about several things. */
type Turn = { name?: string; was: string; is: string };

/** How many of them fit one line of the table. */
const FIT = 2;

/** What a question is asked for: the first sizes that changed, or else why in words. */
function askedFor(question: Asked["question"], before: Before): Turn[] | string {
  const turns = questionFacts(question, before).flatMap(({ name, was, is }) => (was === undefined ? [] : [{ name, was, is }]));
  return turns.length > 0 ? turns.slice(0, FIT) : whyText(question, before);
}

const turnText = ({ name, was, is }: Turn) => `${name ? `${name} ` : ""}${t("compare.fromTo", { from: was, to: is })}`;

/** What became of something, in one line: in words, or as was and is, with what it is now in the full text colour. */
const What = ({ what }: { what: Turn[] | string }) => (
  <span title={typeof what === "string" ? what : what.map(turnText).join(t("common.comma"))} className="truncate tabular-nums">
    {typeof what === "string"
      ? what
      : what.map(({ name, was, is }, at) => (
          <Fragment key={at}>
            <span className="text-muted-foreground">
              {at > 0 && t("common.comma")}
              {name && `${name} `}
              {was} →{" "}
            </span>
            {is}
          </Fragment>
        ))}
  </span>
);

/** One line. All of it is the button, but for the answer in its last column. */
function Row({ on, tall, lead, title, what, parts, onClick, children }: { on: boolean; tall?: boolean; lead: ReactNode; title: string; what: Turn[] | string; parts: number | null; onClick: () => void; children?: ReactNode }) {
  return (
    <div className="relative px-1.5">
      <button type="button" aria-pressed={on} aria-label={title} onClick={onClick} className="item absolute inset-x-1.5 inset-y-px" />
      <div className={cn(COLUMNS, "pointer-events-none relative px-1.5", tall ? "h-8.5" : "h-7")}>
        <span className="flex min-w-0 items-center gap-2">
          <span className="grid w-4 shrink-0 place-items-center">{lead}</span>
          <span title={title} className="truncate text-(length:--fs-name)">
            {title}
          </span>
        </span>
        <What what={what} />
        <span className="text-right text-muted-foreground tabular-nums">{parts === null ? "" : numberText(parts)}</span>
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
      <span className="pointer-events-auto w-80 max-w-full">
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
