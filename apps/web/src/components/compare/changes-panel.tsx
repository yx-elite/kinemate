"use client";

import type { ChangeCounts, UpdatePreview } from "@kinemate/schema";
import type { CompareKind } from "@kinemate/viewer";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { Check, ChevronDown, Equal } from "lucide-react";
import type { ReactNode } from "react";
import { FootLine, SLIM, strong } from "@/components/model/hidden-foot";
import { PanelHead, usePanel } from "@/components/model/panel";
import { CARD_TITLE, FOOT_LINES } from "@/components/model/stage-card";
import { Tool } from "@/components/model/stage-tools";
import { RefBadge } from "@/components/motion/ref-mark";
import { DOTS, type DotState } from "@/components/status-dot";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { drawn } from "@/lib/drawn";
import { GLIDE } from "@/lib/glide";
import type { Preview } from "./use-preview";
import { type Answer, answerText, becameText, type Before, DOT, isSuggested, type itemsOf, whyText } from "./compare-words";

export type Items = ReturnType<typeof itemsOf>;
/** What the list and the table show. `items` are the ones of the kind that shows now (`only`), and every question. */
export type ListProps = {
  before: Before;
  preview: Preview;
  items: Items;
  chosen: string | null;
  onChoose: (key: string) => void;
  /** The answer a question has now: yours, or the suggested one. */
  answerOf: (question: Items["questions"][number]["question"]) => Answer;
  only: CompareKind | null;
  onOnly: (kind: CompareKind | null) => void;
  hidesSame: boolean;
  onHideSame: (hide: boolean) => void;
};

/** The colour of a change, the same as its parts have in 3D. The words beside it say the same. */
export const Dot = ({ state }: { state: DotState }) => <span aria-hidden className={cn("size-2 rounded-full", DOTS[state])} />;

/** The number of a question: the same on its row, on its pin in 3D and in the update dialog. In the live colour while you look at it. */
export const CheckBadge = ({ n, on }: { n: number; on: boolean }) => <RefBadge n={n} className={on ? "bg-live text-on-live" : undefined} />;

/** The title of the list, with the two files (`fromTo`) in a tag where the page doesn't name them itself. */
export function ChangesTitle({ fromTo, tag }: { fromTo: string | null; tag?: string }) {
  return (
    <>
      <h2 className={cn(CARD_TITLE, "shrink-0")}>{t("compare.changes")}</h2>
      {fromTo && <Tag className={cn("tabular-nums", tag)}>{fromTo}</Tag>}
    </>
  );
}

/** The four sums of the parts that changed, with their colours. */
const sumsOf = ({ moved, reshaped, added, removed }: ChangeCounts) =>
  [
    { kind: "moved", name: t("compare.sums.moved"), dot: "busy", count: moved },
    { kind: "reshaped", name: t("compare.sums.reshaped"), dot: "busy", count: reshaped },
    { kind: "added", name: t("compare.sums.added"), dot: "ok", count: added },
    { kind: "removed", name: t("compare.sums.removed"), dot: "bad", count: removed },
  ] as const satisfies readonly { kind: CompareKind; name: string; dot: DotState; count: number }[];

/** The four sums, each a switch that leaves only its own kind in the list and in 3D. Two to a row in the panel, and all in one over the table (`row`). */
export function Kinds({ preview, only, onOnly, row = false }: Pick<ListProps, "preview" | "only" | "onOnly"> & { row?: boolean }) {
  return (
    <div role="group" aria-label={t("compare.only")} className={row ? "flex shrink-0 items-center gap-1" : "grid shrink-0 grid-cols-2 gap-x-1 gap-y-0.5 px-1.5 pb-2"}>
      {sumsOf(preview.counts).map(({ kind, name, dot, count }) => (
        <button key={kind} type="button" disabled={count === 0} aria-pressed={only === kind} onClick={() => onOnly(only === kind ? null : kind)} className={cn("item flex min-w-0 items-center gap-2 text-(length:--fs-row) disabled:opacity-50 pointer-coarse:h-9", row ? "h-7 px-2" : "h-6.5 px-1.5")}>
          <span className={cn("grid shrink-0 place-items-center", row ? "w-2" : "w-4")}>
            <Dot state={dot} />
          </span>
          <span className="truncate">{name}</span>
          <span className={cn("text-muted-foreground tabular-nums", !row && "ml-auto")}>{numberText(count)}</span>
        </button>
      ))}
    </div>
  );
}

/** The title over a part of the list, with how many there are. `aside` says what the values under it are. */
export function GroupHead({ title, count, aside }: { title: string; count: number; aside?: string }) {
  return (
    <div className="flex items-center gap-2 text-(length:--fs-row) whitespace-nowrap">
      <h3 className="font-semibold text-foreground">{title}</h3>
      <span className="text-muted-foreground tabular-nums">{numberText(count)}</span>
      {aside && <span className="ml-auto truncate text-(length:--fs-note) text-muted-foreground">{aside}</span>}
    </div>
  );
}

/** How many motions carry over with no question. */
export const carriedText = ({ carried, questions }: UpdatePreview) => drawn(questions.length > 0 ? "compare.carry" : "compare.carryAll", { count: carried, number: strong(numberText(carried)) });

/** How many parts are the same in both files, with the button that hides them in 3D. */
export const SameLine = ({ preview, hidesSame, onHideSame }: Pick<ListProps, "preview" | "hidesSame" | "onHideSame">) => (
  <FootLine
    icon={<Equal aria-hidden className="size-3 shrink-0" />}
    buttons={
      <Button variant="raised" size="sm" className={SLIM} onClick={() => onHideSame(!hidesSame)}>
        {t(hidesSame ? "model.show.show" : "model.show.hide")}
      </Button>
    }
  >
    {drawn("compare.unchanged", { count: preview.counts.same, number: strong(numberText(preview.counts.same)) })}
  </FootLine>
);

/**
 * The list of what changed between two STEP files, beside the 3D view. While it floats, `shut` folds it to its title.
 * On a side its title folds the side.
 */
export function ChangesPanel({ fromTo, list, shut, onShut }: { fromTo: string | null; list: ListProps | null; shut: boolean; onShut: (shut: boolean) => void }) {
  const { side } = usePanel();
  const folded = shut && side === null;
  const word = t(folded ? "compare.unfold" : "compare.fold");
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelHead fold={t("compare.fold")}>
        <ChangesTitle fromTo={fromTo} />
        <span className="flex-1" />
        {side === null && (
          <Tool label={word} side="bottom" render={<Button variant="quiet" size="icon-sm" aria-expanded={!folded} onClick={() => onShut(!folded)} />}>
            <ChevronDown className={cn("transition-transform", GLIDE, folded && "-rotate-90")} />
          </Tool>
        )}
      </PanelHead>
      {list && !folded && <ChangesList {...list} />}
    </div>
  );
}

/** All that is under the title of the list: the sums, what to check, the other changes, and what stays as it is. */
export function ChangesList({ before, preview, items, chosen, onChoose, answerOf, only, onOnly, hidesSame, onHideSame }: ListProps) {
  const suggested = items.questions.every(({ question }) => isSuggested(question, answerOf(question)));
  return (
    <>
      <Kinds preview={preview} only={only} onOnly={onOnly} />
      <ScrollArea fade className="min-h-0 flex-auto" viewportClassName="flex flex-col gap-2 px-1.5 pb-2">
        {items.questions.length > 0 && (
          <Group head={<GroupHead title={t("compare.toCheck")} count={items.questions.length} aside={t(suggested ? "compare.suggestedAnswer" : "compare.answer")} />}>
            {items.questions.map(({ key, at, title, question }) => (
              <Row key={key} on={key === chosen} lead={<CheckBadge n={at} on={key === chosen} />} title={title} under={whyText(question, before)} answer={answerText(question, answerOf(question), before)} onClick={() => onChoose(key)} />
            ))}
          </Group>
        )}
        {items.changes.length > 0 && (
          <Group head={"questions" in preview && <GroupHead title={t("compare.others")} count={items.changes.length} />}>
            {items.changes.map(({ key, title, change }) => (
              <Row key={key} on={key === chosen} lead={<Dot state={DOT[change.kind]} />} title={title} under={becameText(change, before)} aside={t("counts.parts", { count: change.parts })} onClick={() => onChoose(key)} />
            ))}
          </Group>
        )}
      </ScrollArea>
      <div className={FOOT_LINES}>
        {"questions" in preview && <FootLine icon={<Check aria-hidden className="size-3 shrink-0" />}>{carriedText(preview)}</FootLine>}
        <SameLine preview={preview} hidesSame={hidesSame} onHideSame={onHideSame} />
      </div>
    </>
  );
}

const Group = ({ head, children }: { head: ReactNode; children: ReactNode }) => (
  <section>
    {head && <div className="px-1.5 pt-1.5 pb-1">{head}</div>}
    <ul className="flex flex-col gap-px">{children}</ul>
  </section>
);

/** One question or change: its whole name, what became of it under that, and for a question the answer it has now. */
function Row({ on, lead, title, under, answer, aside, onClick }: { on: boolean; lead: ReactNode; title: string; under: string; answer?: string; aside?: string; onClick: () => void }) {
  return (
    <li>
      <button type="button" aria-pressed={on} onClick={onClick} className="item row-tall grid w-full min-w-0 grid-cols-[1rem_minmax(0,1fr)] gap-x-2 px-1.5 py-0.75 text-left text-(length:--fs-row) leading-4.5 text-muted-foreground tabular-nums">
        <span className="grid h-5 place-items-center">{lead}</span>
        <span className="line-clamp-2 text-(length:--fs-name) leading-5 text-foreground">{title}</span>
        <span className="col-start-2 flex min-w-0 items-baseline gap-3">
          <span className="line-clamp-2 min-w-0 flex-1">{under}</span>
          {aside && <span className="shrink-0">{aside}</span>}
        </span>
        {answer && (
          <>
            <Check aria-hidden size={13} className="mt-0.75 justify-self-center" />
            <span className="line-clamp-2 text-foreground">{answer}</span>
          </>
        )}
      </button>
    </li>
  );
}
