"use client";

import { dollyOf, SHOT_SECONDS, TOUR_TITLE_MAX, TOUR_WORDS_MAX, type TourShot, VIEW_PARTS_MAX } from "@kinemate/schema";
import { factsText, t } from "@kinemate/words";
import { cn } from "cn";
import { Box, ChevronDown, Clapperboard, Minus, Play, Plus, RotateCcw, Trash2 } from "lucide-react";
import { type ChangeEvent, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { SparklesIcon } from "@/components/icons/sparkles";
import { EVEN } from "@/components/look/parts";
import { DetailsCard, ReadOnlyWhy } from "@/components/model/details-card";
import { PanelHead } from "@/components/model/panel";
import { CARD_FOOT } from "@/components/model/stage-card";
import { Tool } from "@/components/model/stage-tools";
import { Fact, Field } from "@/components/motion/timeline/field";
import { PickMenu } from "@/components/motion/timeline/step-card";
import { round } from "@/components/motion/timeline/words";
import { NumberField } from "@/components/number-field";
import { Segmented } from "@/components/segmented";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { GLIDE } from "@/lib/glide";
import type { From } from "./auto-tour";
import { MoveGrid, moveName, moveOf, MOVES, waysIn } from "./camera-moves";
import { HiddenList } from "./film-hiding";
import { usePicture } from "./shot-picture";
import { Still } from "./still";
import type { CameraLine } from "./use-camera-line";
import type { FilmHidingState } from "./use-film-hiding";
import type { PictureEnd } from "./use-shot-pictures";
import type { Showcase } from "./use-showcase";
import { WalkFields } from "./walk-fields";

/** The compass's nine places, as `compass` lays them out, and as arrows from the middle for its buttons. */
const SIDES = [
  ["backLeft", "↖"],
  ["back", "↑"],
  ["backRight", "↗"],
  ["left", "←"],
  ["top", "●"],
  ["right", "→"],
  ["frontLeft", "↙"],
  ["front", "↓"],
  ["frontRight", "↘"],
] as const;
const sameFrom = (a: From, b: From) => a.every((part, axis) => part === b[axis]);

/** What you type shows until you leave the field, and is kept then: Enter leaves it, and Escape puts back what it said. */
function useTyped(value: string, onCommit: (text: string) => void) {
  const [text, setText] = useState<string>();
  return {
    value: text ?? value,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setText(event.target.value),
    onBlur: () => {
      if (text !== undefined && text.trim() !== value) onCommit(text.trim());
      setText(undefined);
    },
    onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === "Enter" && !event.shiftKey) event.currentTarget.blur();
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setText(undefined);
    },
  };
}

type Props = {
  camera: CameraLine;
  showcase: Showcase;
  shot: TourShot;
  /** What the tour's film hides, and the way to a list of all that this shot does. */
  film: FilmHidingState;
  onFindHidden?: () => void;
  /** The part chosen on the stage, which the camera can follow or look through. */
  selected: { path: string; name: string } | null;
  /** Why the shot can't be changed here. Undefined in the window that builds. */
  readOnlyWhy?: string;
  /** Opens the chat with Kinora about the shot. Undefined where nobody can ask. */
  onAsk?: () => void;
  onPlay: () => void;
  onClose: () => void;
};

/**
 * The chosen shot's card, in the details panel in place of a step's: its title, which you type over, where it stands in the
 * tour and in the cycle, the description the film shows under its title, what its camera does, and its first and last pictures, each with **Set**, which
 * takes the view now, or for a walk its points and how high it is carried. Then the step it starts with and
 * how the film goes into it, which a walk has under More, and what the film hides in it. The rest is folded under More too: the side it looks from, how long it lasts, what it looks through, and the way back to
 * Kinemate's own framing. In a window that doesn't build it only shows the shot and plays it. While a change
 * of Kinora's waits, the fields stay in their places and can't be changed.
 */
export function ShotCard({ camera, showcase, shot, film, onFindHidden, selected, readOnlyWhy, onAsk, onPlay, onClose }: Props) {
  const off = readOnlyWhy !== undefined;
  /** Whether a change of Kinora's waits. */
  const waits = camera.waiting !== null;
  const change = (next: Partial<TourShot>) => camera.change(shot.id, next);
  const bar = camera.spanOf(shot);
  const move = moveOf(shot);
  const { walk } = camera;
  const follows = dollyOf(shot)?.follow;
  const choices = showcase.followChoices(follows, selected).map((choice) => ({ ...choice, icon: Box }));
  /** The name of what the camera follows, while it is known. */
  const followed = choices.find(({ value }) => value === follows)?.label;
  const { Icon } = MOVES[move];
  const [more, setMore] = useState(false);
  return (
    <DetailsCard aria-label={t("tour.card.label", { title: shot.title })}>
      <PanelHead close={t("tour.card.close")} onClose={onClose}>
        <Clapperboard aria-hidden size={14} className="shrink-0" />
        {off ? (
          <h2 className="min-w-0 flex-1 truncate text-(length:--fs-name) font-semibold">{shot.title}</h2>
        ) : (
          <TitleField key={shot.id} title={shot.title} readOnly={waits} onChange={(title) => change({ title })} />
        )}
        {!off && (
          <Tool label={t("tour.card.delete")} shortcut="deleteStep" render={<Button variant="quiet" size="icon-sm" disabled={waits} onClick={() => camera.remove(shot.id)} className="hover:text-bad" />}>
            <Trash2 className="size-3.5" />
          </Tool>
        )}
      </PanelHead>
      {/* A new shot starts with fresh fields: what you were typing belonged to the shot before. */}
      <ScrollArea key={shot.id} fade className="min-h-0 flex-auto" viewportClassName="card-fresh">
        <div className="card-fields flex flex-col gap-3 px-3 pt-1 pb-3.5">
          <ReadOnlyWhy>{readOnlyWhy ?? (waits ? t("tour.card.waits") : undefined)}</ReadOnlyWhy>
          <dl className="grid grid-cols-2 gap-x-2">
            <Fact name={t("tour.card.shot")}>{factsText([t("tour.card.place", { number: camera.chosenAt + 1, all: camera.shots.length }), ...(camera.cycles > 1 ? [t("tour.card.cycle", { cycle: bar.cycle })] : [])])}</Fact>
            <Fact name={t("tour.card.when")}>{bar.covered ? t("tour.card.covered") : t("common.times.arrow", { from: round(bar.from), to: round(bar.to) })}</Fact>
          </dl>
          <Fields locked={waits} className="gap-3">
            {!off && <DescriptionField text={shot.words ?? ""} onChange={(words) => change({ words })} />}
            {off && shot.words && (
              <Described>
                <p className="leading-4.5 break-words whitespace-pre-wrap">{shot.words}</p>
              </Described>
            )}
            {off ? (
              <p className="flex items-center gap-2 font-medium">
                <Icon size={14} className="shrink-0" />
                {follows === undefined ? moveName(move) : followed ? t("tour.card.followsThing", { thing: followed }) : t("tour.card.followsPart")}
              </p>
            ) : (
              <MoveGrid value={move === "way" ? null : move} onPick={(next) => camera.setMove(shot.id, next)} />
            )}
            {!off && follows !== undefined && (
              <Field label={t("tour.card.follows")}>
                <PickMenu label={t("tour.card.followsLabel")} value={follows} options={choices} disabled={false} onChange={(next) => camera.setFollow(shot.id, next)} className="w-full" />
              </Field>
            )}
            {walk && !off && <WalkFields camera={camera} walk={walk} showcase={showcase} selected={selected} />}
            {!walk && (
              <div className="grid grid-cols-2 gap-3">
                {(["start", "end"] as const).map((end) => (
                  <div key={end} className="flex min-w-0 flex-col gap-0.5">
                    <CardPicture camera={camera} shot={shot} end={end} />
                    <span className="flex h-6 items-center justify-between text-muted-foreground">
                      {t(`tour.ends.${end}`)}
                      {!off && !waits && (
                        <Tool label={t(`tour.card.setHints.${end}`)} render={<Button variant="link" size="sm" className="h-6 px-0 text-(length:--fs-row) text-foreground/80 hover:text-foreground" onClick={end === "start" ? camera.setStart : camera.setEnd} />}>
                          {t("tour.card.set")}
                        </Tool>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Fields>
          {!off && (
            <div className="flex flex-col">
              {!walk && (
                <Fields locked={waits}>
                  <StartFields locked={waits} showcase={showcase} shot={shot} onChange={change} />
                </Fields>
              )}
              <HiddenList film={film} shot={shot} locked={waits} onMore={onFindHidden} />
              <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="focus-ring flex min-h-8 items-center gap-1 font-medium whitespace-nowrap">
                {t("tour.card.more")}
                <ChevronDown aria-hidden size={14} className={cn("text-muted-foreground transition-transform", GLIDE, more && "rotate-180")} />
                {!more && <span className="ml-auto text-right font-normal whitespace-normal text-muted-foreground">{t(walk ? "tour.card.moreHoldsWalk" : "tour.card.moreHolds")}</span>}
              </button>
              {more && (
                <Fields locked={waits}>
                  {walk && <StartFields locked={waits} showcase={showcase} shot={shot} onChange={change} />}
                  <MoreFields locked={waits} camera={camera} showcase={showcase} shot={shot} selected={selected} onChange={change} />
                </Fields>
              )}
            </div>
          )}
          {off && <HiddenList film={film} shot={shot} locked onMore={onFindHidden} />}
        </div>
      </ScrollArea>
      <div className={CARD_FOOT}>
        <Button variant="raised" size="sm" className="flex-1" onClick={onPlay}>
          <Play />
          {t("tour.card.play")}
        </Button>
        {onAsk && (
          <ActionButton icon={SparklesIcon} variant="raised" size="sm" className="flex-1" onClick={onAsk}>
            {t("common.chat")}
          </ActionButton>
        )}
      </div>
    </DetailsCard>
  );
}

/** The shot's title, which you type over. What you type is this shot's, also when another one is chosen meanwhile. */
function TitleField({ title, readOnly, onChange }: { title: string; readOnly: boolean; onChange: (title: string) => void }) {
  const typed = useTyped(title, (text) => text && onChange(text));
  return <input aria-label={t("tour.card.title")} readOnly={readOnly} {...typed} maxLength={TOUR_TITLE_MAX} spellCheck={false} className="item -ml-1.5 h-7 min-w-0 flex-1 cursor-text truncate bg-transparent px-1.5 text-(length:--fs-name) font-semibold focus:cursor-auto" />;
}

/** The shot's description under its small name, which looks as the names of the facts over it do. */
function Described({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-(length:--fs-note) leading-4 text-muted-foreground">{t("tour.card.words")}</span>
      {children}
    </div>
  );
}

/** The description the film shows under the shot's title. Its box is one line high and grows with the words to three lines, then it scrolls. */
function DescriptionField({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  const typed = useTyped(text, onChange);
  const lines = "px-2 py-[5px] leading-4.5 break-words whitespace-pre-wrap";
  return (
    <Described>
      <ScrollArea fade viewportClassName="[--fade:12px]" className="field max-h-16 has-[textarea:focus-visible]:[box-shadow:var(--shadow-field-focus)]">
        <div className="relative">
          {/* The same words, unseen, give the box its height at any width of the panel. The space keeps a line that is still empty. */}
          <div aria-hidden className={cn("invisible", lines)}>
            {typed.value}{" "}
          </div>
          <textarea aria-label={t("tour.card.wordsLabel")} {...typed} rows={1} maxLength={TOUR_WORDS_MAX} placeholder={t("tour.card.wordsHint")} className={cn("absolute inset-0 size-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted-foreground", lines)} />
        </div>
      </ScrollArea>
    </Described>
  );
}

/** Fields of the card under each other, all greyed at once while they are `locked`. A `<Segmented>` in them takes `locked` itself: its parts are no form buttons, so a locked fieldset doesn't stop them. */
function Fields({ locked, className, children }: { locked: boolean; className?: string; children: ReactNode }) {
  return (
    <fieldset disabled={locked} className={cn("flex min-w-0 flex-col", className)}>
      {children}
    </fieldset>
  );
}

/** The shot's first or last picture. */
function CardPicture({ camera, shot, end }: Pick<Props, "camera" | "shot"> & { end: PictureEnd }) {
  return <Still picture={usePicture(camera, shot, end, true)} className="aspect-video w-full" />;
}

type FieldsProps = Pick<Props, "camera" | "showcase" | "shot" | "selected"> & { locked: boolean; onChange: (next: Partial<TourShot>) => void };

/** What the shot starts with, and how the film goes into it. */
function StartFields({ locked, showcase, shot, onChange }: Pick<FieldsProps, "locked" | "showcase" | "shot" | "onChange">) {
  return (
    <>
      <Field label={t("tour.card.startsWith")}>
        <PickMenu
          label={t("tour.card.startsWithLabel")}
          value={shot.step ?? ""}
          options={[{ value: "", label: t("tour.card.noStep"), icon: Minus }, ...showcase.steps.map(({ id, ...step }) => ({ value: id, ...step }))]}
          disabled={false}
          onChange={(step) => onChange({ step: step || undefined })}
          className="w-full"
        />
      </Field>
      <Field label={t("tour.card.wayIn")} under>
        <Segmented size="sm" disabled={locked} label={t("tour.card.wayInLabel")} value={shot.transition ?? "glide"} onChange={(transition) => onChange({ transition })} choices={waysIn()} className={EVEN} />
      </Field>
    </>
  );
}

/** What a shot rarely needs: the side it looks from while Kinemate frames it, its length, and what it looks through. */
function MoreFields({ locked, camera, showcase, shot, selected, onChange }: FieldsProps) {
  const box = useRef<HTMLDivElement>(null);
  // They open under the card's fold: bring them in sight.
  // A scroll gives back a promise in newer browsers, which React would call as the clean-up.
  useEffect(() => void box.current?.scrollIntoView({ block: "nearest" }), []);
  const { sides } = showcase;
  const { cycle, from, to } = camera.spanOf(shot);
  const side = SIDES[sides.findIndex((one) => sameFrom(one, shot.from))]?.[0];
  return (
    <div ref={box} className="flex flex-col">
      <Field label={t("tour.card.length")}>
        <NumberField label={t("tour.card.length")} value={Math.round((to - from) * 100) / 100} unit={t("common.unit.seconds")} least={SHOT_SECONDS.least} most={SHOT_SECONDS.most} onCommit={(seconds) => camera.put(shot.id, cycle, from, seconds)} className="w-full" />
      </Field>
      <SeeThroughField locked={locked} shot={shot} selected={selected} onChange={onChange} />
      {camera.walk ? null : shot.camera ? (
        <Field label={t("tour.card.view")}>
          <Button variant="raised" size="sm" onClick={() => onChange({ camera: undefined })}>
            <RotateCcw />
            {t("tour.card.framing")}
          </Button>
        </Field>
      ) : (
        <div className="grid grid-cols-[6.125rem_minmax(0,1fr)] items-start gap-x-2 pt-1.5">
          <span className="flex min-w-0 flex-col text-muted-foreground">
            {t("tour.card.seenFrom")}
            <span className="text-foreground">{t(side ? `tour.sides.${side}` : "tour.card.ownSide")}</span>
          </span>
          <div role="radiogroup" aria-label={t("tour.card.seenFromLabel")} className="grid w-fit grid-cols-3 gap-0.5">
            {sides.map((from, at) => (
              <Tip key={SIDES[at]![0]} label={t(`tour.sides.${SIDES[at]![0]}`)}>
                <button type="button" role="radio" aria-checked={sameFrom(from, shot.from)} aria-label={t(`tour.sides.${SIDES[at]![0]}`)} data-checked={sameFrom(from, shot.from) || undefined} onClick={() => camera.change(shot.id, { from })} className="item grid size-6 place-items-center text-(length:--fs-note) text-muted-foreground">
                  {SIDES[at]![1]}
                </button>
              </Tip>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** What a shot draws see-through, as a choice: nothing, what is in the way of what it looks at, or parts you chose. */
export function seeThroughOf(shot: TourShot, selected: Props["selected"]) {
  const chosen = Array.isArray(shot.seeThrough) ? shot.seeThrough : null;
  return {
    chosen,
    value: shot.seeThrough === "auto" ? "auto" : chosen ? "chosen" : "off",
    choices: [
      { value: "off", label: t("tour.card.seeThroughChoices.off") },
      { value: "auto", label: t("tour.card.seeThroughChoices.auto") },
      ...(chosen || selected ? [{ value: "chosen", label: chosen ? t("counts.parts", { count: chosen.length }) : t("tour.card.seeThroughChoices.selected") }] : []),
    ],
    /** The change that a choice makes. */
    pick: (next: string): Partial<TourShot> => ({ seeThrough: next === "off" ? undefined : next === "auto" ? "auto" : (chosen ?? (selected ? [selected.path] : undefined)) }),
  };
}

/** What the shot draws see-through while it shows. While some parts are chosen, the one selected on the stage can join them. */
function SeeThroughField({ locked, shot, selected, onChange }: Pick<FieldsProps, "locked" | "shot" | "selected" | "onChange">) {
  const { chosen, value, choices, pick } = seeThroughOf(shot, selected);
  // A list holds as many parts as a view frames, at most.
  const joins = chosen && chosen.length < VIEW_PARTS_MAX && selected && !chosen.includes(selected.path) ? selected : null;
  return (
    <Field label={t("tour.card.seeThrough")} info={t("tour.card.seeThroughInfo")} under>
      <span className="flex min-w-min flex-1 items-center gap-1">
        <Segmented size="sm" disabled={locked} label={t("tour.card.seeThroughLabel")} value={value} onChange={(next) => onChange(pick(next))} choices={choices} className={EVEN} />
        {joins && (
          <Tool label={t("tour.card.addPart", { part: joins.name })} render={<Button variant="quiet" size="icon-sm" onClick={() => onChange({ seeThrough: [...chosen!, joins.path] })} />}>
            <Plus />
          </Tool>
        )}
      </span>
    </Field>
  );
}
