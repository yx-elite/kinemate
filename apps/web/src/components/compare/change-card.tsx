"use client";

import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { Fragment } from "react";
import { DetailsCard } from "@/components/model/details-card";
import { PanelHead } from "@/components/model/panel";
import { CARD_FOOT, CARD_TITLE } from "@/components/model/stage-card";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CheckBadge, Dot } from "./changes-panel";
import { type Before, changeFacts, DOT, type Fact, type Item, type Named, questionFacts } from "./compare-words";
import { AskKinora, type Kinora } from "./ask-kinora";
import { type Asked, askText, QuestionAnswers } from "./question-answers";

/**
 * The question or the change you look at: what it was and what it is, its parts, and for a question its answers. It is one of
 * several (`at` of `all`), and the two buttons at its foot go to the ones beside it.
 */
export function ChangeCard({ item, at, all, before, asked, kinora, onStep, onClose }: { item: Item; at: number; all: number; before: Before; asked: Asked | null; kinora: Kinora; onStep: (by: 1 | -1) => void; onClose: () => void }) {
  return (
    <DetailsCard aria-label={item.title}>
      <PanelHead close={t("compare.card.close")} onClose={onClose} className="gap-2">
        <span className="grid w-4 shrink-0 place-items-center">{"question" in item ? <CheckBadge n={item.at} on /> : <Dot state={DOT[item.change.kind]} />}</span>
        <h2 data-says={item.title} className={cn(CARD_TITLE, "min-w-0 flex-1 truncate")}>
          {item.title}
        </h2>
      </PanelHead>
      <ScrollArea fade className="min-h-0 flex-initial">
        <div key={item.key} className="card-fresh flex flex-col">
          <Facts facts={"question" in item ? questionFacts(item.question, before) : changeFacts(item.change, before)} />
          {asked && (
            <section className="flex flex-col gap-1.5 px-3 pt-2 pb-3">
              <h3 className={CARD_TITLE}>{askText(asked.question)}</h3>
              <QuestionAnswers {...asked} />
              <AskKinora {...asked} kinora={kinora} />
            </section>
          )}
          {"change" in item && <Names names={item.names} parts={item.change.parts} />}
        </div>
      </ScrollArea>
      <div className={cn(CARD_FOOT, "mt-auto")}>
        <Button variant="raised" size="sm" className="flex-1" disabled={at === 1} onClick={() => onStep(-1)}>
          <ChevronLeft />
          {t("compare.card.previous")}
        </Button>
        <span className="min-w-14 text-center text-(length:--fs-row) text-muted-foreground tabular-nums">{t("compare.card.place", { at, all })}</span>
        <Button variant="raised" size="sm" className="flex-1" disabled={at === all} onClick={() => onStep(1)}>
          <span>{t("compare.card.next")}</span>
          <ChevronRight />
        </Button>
      </div>
    </DetailsCard>
  );
}

/** The names of all the parts of a change, each with how often it is there and the name it had before. One name is the title already. */
function Names({ names, parts }: { names: Named[]; parts: number }) {
  if (names.length < 2) return null;
  return (
    <section className="flex flex-col gap-1 px-3 pt-2 pb-3">
      <h3 className="flex items-center gap-2 font-semibold text-foreground">
        {t("compare.facts.parts")}
        <span className="font-normal text-muted-foreground tabular-nums">{numberText(parts)}</span>
      </h3>
      <ul className="flex flex-col">
        {names.map(({ name, was, count }) => (
          <li key={`${name}\n${was}`} className="flex min-h-6 items-center gap-2">
            <span className="flex min-w-0 flex-1 flex-col">
              <span data-says={name} className="truncate text-foreground">
                {name}
              </span>
              {was !== undefined && (
                <span data-says={was} className="truncate pb-1 text-(length:--fs-note) text-muted-foreground">
                  {t("compare.hadName", { name: was })}
                </span>
              )}
            </span>
            {count > 1 && <span className="text-muted-foreground tabular-nums">{numberText(count)}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Facts in two columns: what, and how it is now, with how it was before it where the two differ. */
function Facts({ facts }: { facts: Fact[] }) {
  return (
    <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-2 gap-y-1.5 px-3 pt-0.5 pb-2 leading-4.5 tabular-nums">
      {facts.map(({ name, was, is }, at) => (
        <Fragment key={at}>
          <dt data-says={name} className="line-clamp-2 text-muted-foreground">
            {name}
          </dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-x-1.5 self-start text-foreground">
            {was !== undefined && (
              <>
                <span className="text-muted-foreground">{was}</span>
                <ArrowRight aria-hidden size={12} className="shrink-0 text-muted-foreground" />
              </>
            )}
            <span className="min-w-0 wrap-anywhere">{is}</span>
          </dd>
        </Fragment>
      ))}
    </dl>
  );
}
