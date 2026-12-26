"use client";

import { t } from "@kinemate/words";
import { cn } from "cn";
import { ChevronLeft, PanelRightClose } from "lucide-react";
import { Fragment } from "react";
import { CARD_TITLE } from "@/components/model/stage-card";
import { Tool } from "@/components/model/stage-tools";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CheckBadge, Dot } from "./changes-panel";
import { type Before, changeFacts, DOT, type Fact, type Item, partNames, questionFacts } from "./compare-words";
import { type Asked, askText, QuestionAnswers } from "./question-answers";

/** How many names of a change's parts its card lists. */
const NAMES = 12;

/**
 * One question or one change, docked at the right of the 3D view: its facts before and after, and for a question its answers.
 * The foot goes to the ones like it, one after the other.
 */
export function ChangeCard({ item, all, from, to, before, answering, onStep, onClose }: { item: Item; all: number; from: string; to: string; before: Before; answering: Pick<Asked, "answer" | "own" | "disabled" | "onAnswer"> | null; onStep: (by: 1 | -1) => void; onClose: () => void }) {
  return (
    <>
      <div className="flex min-h-10 shrink-0 items-start gap-2.5 py-1.5 pr-1.5 pl-3">
        <span className="grid h-7 w-4 shrink-0 place-items-center">{"question" in item ? <CheckBadge n={item.at} on /> : <Dot state={DOT[item.change.kind]} />}</span>
        <h2 className={cn(CARD_TITLE, "min-w-0 flex-1 py-1 leading-5 text-balance wrap-anywhere")}>{item.title}</h2>
        <Tool label={t("compare.card.close")} side="bottom" render={<Button variant="quiet" size="icon-sm" onClick={onClose} />}>
          <PanelRightClose />
        </Tool>
      </div>
      <ScrollArea fade className="flex-auto" viewportClassName="px-3 pb-4">
        <div key={item.key} className="card-fresh flex flex-col gap-5">
          <Facts from={from} to={to} facts={"question" in item ? questionFacts(item.question, before) : changeFacts(item.change, before)} />
          {"question" in item && answering && (
            <section className="flex flex-col gap-2">
              <h3 className={CARD_TITLE}>{askText(item.question)}</h3>
              <QuestionAnswers question={item.question} before={before} {...answering} />
            </section>
          )}
          {"change" in item && <PartNames count={item.change.parts} names={partNames(item.change)} />}
        </div>
      </ScrollArea>
      <div className="flex shrink-0 items-center gap-2 border-t px-3 py-2.5">
        <Button variant="raised" size="sm" disabled={item.at === 1} onClick={() => onStep(-1)}>
          <ChevronLeft />
          {t("compare.card.back")}
        </Button>
        <span className="text-(length:--fs-row) text-muted-foreground tabular-nums">{t("compare.card.place", { at: item.at, all })}</span>
        <Button variant="raised" size="sm" className="ml-auto" disabled={item.at === all} onClick={() => onStep(1)}>
          {t("compare.card.next")}
        </Button>
      </div>
    </>
  );
}

/** Facts in three columns: what, before and after. A fact that is the same in both takes both columns. */
function Facts({ from, to, facts }: { from: string; to: string; facts: Fact[] }) {
  return (
    <div className="grid grid-cols-[88px_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-2 text-(length:--fs-row) leading-4.5 tabular-nums">
      <span />
      <span className="text-muted-foreground">{from}</span>
      <span className="text-muted-foreground">{to}</span>
      {facts.map(({ name, was, is }, at) => (
        <Fragment key={at}>
          <span title={name} className="line-clamp-2 text-muted-foreground">
            {name}
          </span>
          {was !== undefined && <span className="text-muted-foreground wrap-anywhere">{was}</span>}
          <span className={cn("wrap-anywhere", was === undefined && "col-span-2")}>{is}</span>
        </Fragment>
      ))}
    </div>
  );
}

/** What is in a change, by name, when it is more than the one thing its title says. */
function PartNames({ count, names }: { count: number; names: string[] }) {
  if (names.length < 2) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className={CARD_TITLE}>{t("counts.parts", { count })}</h3>
      <ul className="flex flex-col gap-1 text-(length:--fs-row) leading-4.5">
        {names.slice(0, NAMES).map((name) => (
          <li key={name} title={name} className="truncate">
            {name}
          </li>
        ))}
        {names.length > NAMES && <li className="text-muted-foreground">{t("compare.more", { count: names.length - NAMES })}</li>}
      </ul>
    </section>
  );
}
