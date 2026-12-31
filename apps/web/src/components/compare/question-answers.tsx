"use client";

import { Radio as RadioRow } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import type { UpdateQuestion } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Radio } from "@/components/motion/answers";
import { NumberField } from "@/components/number-field";
import { SelectMenu } from "@/components/select-menu";
import { Tag } from "@/components/tag";
import { type Answer, type Before, type Choice, choicesOf, chosenOf, nameOf, thingsToJoin, unitOf } from "./compare-words";

/** A question with the answer it has now. `own`: you chose to set the answer yourself, whatever it says so far. */
export type Asked = { question: UpdateQuestion; before: Before; answer: Answer; own: boolean; disabled?: boolean; onAnswer: (answer: Answer, own: boolean) => void };

/** The choice that shows as chosen, and the way to take another. */
export function useChoices({ question, before, answer, own, onAnswer }: Asked) {
  const choices = choicesOf(question, before);
  const chosen = own ? choices.find((choice) => choice.own) : chosenOf(choices, answer);
  const take = (value: string) => {
    const next = choices.find((choice) => choice.value === value);
    if (next) onAnswer(next.answer, Boolean(next.own));
  };
  return { choices, chosen, take };
}

/** The answers to one question, one under another, with the one Kinemate suggests marked. One you set yourself opens its field right under it. */
export function QuestionAnswers(asked: Asked) {
  const { question } = asked;
  const { choices, chosen, take } = useChoices(asked);
  if (question.asks === "which") return <WhichParts {...asked} question={question} />;
  if (choices.length === 0) return <p className="text-(length:--fs-row) leading-4.5 text-muted-foreground">{t("compare.ask.reach.none")}</p>;
  return (
    <RadioGroup aria-label={askText(question)} value={chosen?.value ?? ""} disabled={asked.disabled} onValueChange={(value) => take(value as string)} className="-mx-1.5 flex flex-col gap-0.5">
      {choices.map((choice) => {
        const on = choice.value === chosen?.value;
        return (
          <div key={choice.value}>
            <RadioRow.Root value={choice.value} className="card-row flex min-h-8 w-full cursor-pointer items-start gap-2.5 px-1.5 py-1.5 text-left">
              <span className="grid h-5 place-items-center">
                <Radio on={on} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col text-(length:--fs-name) leading-5">
                {choice.label}
                {choice.why && <span className="text-(length:--fs-row) leading-4.5 text-muted-foreground">{choice.why}</span>}
              </span>
              {choice.suggested && <Tag className="shrink-0">{t("compare.suggested")}</Tag>}
            </RadioRow.Root>
            {on && choice.own && (
              <div className="flex items-center gap-2 py-1 pr-1.5 pl-8">
                <OwnAnswer {...asked} choice={choice} wide />
              </div>
            )}
          </div>
        );
      })}
    </RadioGroup>
  );
}

/** What a question asks, in its own words. */
export const askText = ({ asks }: UpdateQuestion) => t(`compare.asks.${asks}`);

/** The field for an answer of your own: a number, or a thing of the machine that moves. A number the new name suggests says so. */
export function OwnAnswer({ question, before, answer, disabled, onAnswer, choice, wide }: Asked & { choice: Choice; wide?: boolean }) {
  if (choice.own === "thing") return <SelectMenu wide label={choice.label} value={answer as string} options={thingsToJoin(before)} disabled={disabled} onChange={(id) => onAnswer(id, true)} />;
  const named = question.asks === "travel" && question.named !== undefined && question.named === answer;
  return (
    <>
      <NumberField label={choice.label} value={answer as number} unit={unitOf(question, before)} least={question.asks === "travel" ? 0.1 : 0} disabled={disabled} onCommit={(next) => onAnswer(next, true)} className={cn("flex-none", wide ? "w-28" : "w-24")} />
      {named && wide && <span className="min-w-0 truncate text-(length:--fs-row) text-muted-foreground">{t("compare.ask.travel.named")}</span>}
    </>
  );
}

/** Which new part each old one is now: a menu for each. Nothing to choose from when all its parts are gone. */
function WhichParts({ question, answer, disabled, onAnswer }: Asked & { question: Extract<UpdateQuestion, { asks: "which" }> }) {
  if (question.new.length === 0) return <p className="text-(length:--fs-row) leading-4.5 text-muted-foreground">{t("compare.ask.which.gone")}</p>;
  const now = answer as (string | null)[];
  const options = [...question.new.map((path) => ({ value: path, label: nameOf(path), detail: /:(\d+)$/.exec(path)?.[1] })), "line" as const, { value: "", label: t("compare.ask.which.none") }];
  return (
    <ul className="flex flex-col gap-3">
      {question.old.map((path, at) => (
        <li key={path} className="flex flex-col gap-1">
          <span data-says={path} className="truncate text-(length:--fs-row) text-muted-foreground">
            {nameOf(path)}
          </span>
          <SelectMenu wide label={nameOf(path)} value={now[at] ?? ""} options={options} disabled={disabled} onChange={(next) => onAnswer(now.map((was, index) => (index === at ? next || null : was)), false)} />
        </li>
      ))}
    </ul>
  );
}
