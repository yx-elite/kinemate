"use client";

import { dollyOf, SHOT_SECONDS, TOUR_TITLE_MAX, TOUR_WORDS_MAX, type TourShot, VIEW_PARTS_MAX } from "@kinemate/schema";
import { cn } from "cn";
import { ChevronDown, Minus, Play, Plus, RotateCcw, Trash2, Video } from "lucide-react";
import { type ChangeEvent, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { XIcon } from "@/components/icons/x";
import { EVEN, Row } from "@/components/look/parts";
import { CardFoot, ReadOnlyWhy } from "@/components/model/side-card";
import { CARD_TITLE_ROW } from "@/components/model/stage-card";
import { Tool } from "@/components/model/stage-tools";
import { CONTROL, PickMenu } from "@/components/motion/timeline/step-card";
import { NumberField } from "@/components/number-field";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { GLIDE } from "@/lib/glide";
import type { From } from "./auto-tour";
import { MoveGrid, moveOf, MOVES, WAYS_IN } from "./camera-moves";
import { usePicture } from "./shot-picture";
import { Still } from "./still";
import type { CameraLine } from "./use-camera-line";
import type { PictureEnd } from "./use-shot-pictures";
import type { Showcase } from "./use-showcase";
import { WalkFields } from "./walk-fields";

/** The compass's nine places, as `compass` lays them out, and as arrows from the middle for its buttons. */
const SIDES = [
  ["Back left", "↖"],
  ["Back", "↑"],
  ["Back right", "↗"],
  ["Left", "←"],
  ["Top", "●"],
  ["Right", "→"],
  ["Front left", "↙"],
  ["Front", "↓"],
  ["Front right", "↘"],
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
  /** The part chosen on the stage, which the camera can follow or look through. */
  selected: { path: string; name: string } | null;
  /** Why the shot can't be changed here. Undefined in the window that builds. */
  readOnlyWhy?: string;
  onPlay: () => void;
  onClose: () => void;
};

/**
 * The chosen shot's card, in the `SideCard`: its title, which you type over, where it stands in the
 * tour and in the cycle, what its camera does, and its first and last pictures, each with **Set**, which
 * takes the view now, or for a walk its points and how high it is carried. Then the step it starts with and
 * how the film goes into it, which a walk has under More. The rest is folded there too: its words, the side it looks from, how long it lasts, what it looks through, and the way back to
 * Kinemate's own framing. In a window that doesn't build it only shows the shot and plays it.
 */
export function ShotCard({ camera, showcase, shot, selected, readOnlyWhy, onPlay, onClose }: Props) {
  const off = readOnlyWhy !== undefined;
  const change = (next: Partial<TourShot>) => camera.change(shot.id, next);
  const title = useTyped(shot.title, (text) => text && change({ title: text }));
  const bar = camera.spanOf(shot);
  const move = moveOf(shot);
  const { walk } = camera;
  const own = dollyOf(shot);
  const follows = own?.follow;
  const choices = showcase.followChoices(follows, selected);
  const { label, Icon } = MOVES[move];
  const [more, setMore] = useState(false);
  return (
    <>
      <div className={CARD_TITLE_ROW}>
        <Video aria-hidden size={15} className="shrink-0 text-muted-foreground" />
        {off ? (
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{shot.title}</h2>
        ) : (
          <input aria-label="Title of the shot" {...title} maxLength={TOUR_TITLE_MAX} spellCheck={false} className="item -ml-1.5 h-7 min-w-0 flex-1 cursor-text truncate bg-transparent px-1.5 text-sm font-semibold focus:cursor-auto" />
        )}
        {!off && camera.shots.length > 1 && (
          <Tool label="Delete the shot" shortcut="deleteStep" render={<Button variant="quiet" size="icon-sm" onClick={() => camera.remove(shot.id)} className="hover:text-bad" />}>
            <Trash2 />
          </Tool>
        )}
        <Button variant="quiet" size="icon-sm" aria-label="Close the shot" onClick={onClose}>
          <XIcon size={16} />
        </Button>
      </div>
      <ScrollArea key={shot.id} className="min-h-0 flex-1">
        <ReadOnlyWhy>{readOnlyWhy}</ReadOnlyWhy>
        <div className="flex flex-col gap-2 px-3 pb-2">
          <p className="flex justify-between gap-3 text-xs text-muted-foreground tabular-nums">
            <span>
              Shot {camera.chosenAt + 1} of {camera.shots.length}
              {camera.cycles > 1 && ` · Cycle ${bar.cycle}`}
            </span>
            <span>{bar.covered ? "Covered by a later shot" : `${bar.from.toFixed(1)} to ${bar.to.toFixed(1)} s`}</span>
          </p>
          {off ? (
            <p className="flex h-7 items-center gap-2 text-[13px] font-medium">
              <Icon size={15} className="shrink-0 text-muted-foreground" />
              {follows === undefined ? label : `Follows ${choices.find(({ value }) => value === follows)?.label ?? "a part"}`}
            </p>
          ) : (
            <MoveGrid value={move === "way" ? null : move} onPick={(next) => camera.setMove(shot.id, next)} />
          )}
          {!off && follows !== undefined && (
            <Row label="Follows">
              <PickMenu label="What the camera follows" value={follows} options={choices} disabled={false} onChange={(next) => change({ camera: { ...own!, follow: next } })} />
            </Row>
          )}
          {walk && !off && <WalkFields camera={camera} walk={walk} showcase={showcase} selected={selected} />}
          {!walk && <div className="grid grid-cols-2 gap-2">
            {(["start", "end"] as const).map((end) => (
              <div key={end} className="flex min-w-0 flex-col">
                <CardPicture camera={camera} shot={shot} end={end} />
                <span className="flex h-7 items-center gap-2.5 font-medium">
                  {end === "start" ? "Start" : "End"}
                  {!off && (
                    <Tool label={`Set the ${end} to the view now`} render={<Button variant="link" size="sm" className="px-0" onClick={end === "start" ? camera.setStart : camera.setEnd} />}>
                      Set
                    </Tool>
                  )}
                </span>
              </div>
            ))}
          </div>}
          {!off && (
            <div className="flex flex-col">
              {!walk && <StartFields showcase={showcase} shot={shot} onChange={change} />}
              <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="focus-ring flex h-8 items-center justify-between gap-3 text-[13px] font-medium">
                More
                <span className="flex items-center gap-1.5 font-normal text-muted-foreground">
                  {more ? null : walk ? "Starts, way in, words" : "Words, see-through"}
                  <ChevronDown aria-hidden size={14} className={cn("transition-transform", GLIDE, more && "rotate-180")} />
                </span>
              </button>
              {more && walk && <StartFields showcase={showcase} shot={shot} onChange={change} />}
              {more && <MoreFields camera={camera} showcase={showcase} shot={shot} selected={selected} onChange={change} />}
            </div>
          )}
        </div>
      </ScrollArea>
      <CardFoot>
        <Button variant="raised" size="sm" className="flex-1" onClick={onPlay}>
          <Play />
          Play shot
        </Button>
      </CardFoot>
    </>
  );
}

/** The shot's first or last picture. */
function CardPicture({ camera, shot, end }: Pick<Props, "camera" | "shot"> & { end: PictureEnd }) {
  return <Still picture={usePicture(camera, shot, end, true)} className="aspect-video w-full" />;
}

type FieldsProps = Pick<Props, "camera" | "showcase" | "shot" | "selected"> & { onChange: (next: Partial<TourShot>) => void };

/** What the shot starts with, and how the film goes into it. */
function StartFields({ showcase, shot, onChange }: Pick<FieldsProps, "showcase" | "shot" | "onChange">) {
  return (
    <>
      <Row label="Starts with">
        <PickMenu
          label="The step the shot starts with"
          value={shot.step ?? ""}
          options={[{ value: "", label: "No step", icon: Minus }, ...showcase.steps.map(({ id, ...step }) => ({ value: id, ...step }))]}
          disabled={false}
          onChange={(step) => onChange({ step: step || undefined })}
        />
      </Row>
      <Row label="Way in">
        <Segmented size="sm" label="How the film goes into the shot" value={shot.transition ?? "glide"} onChange={(transition) => onChange({ transition })} choices={WAYS_IN} className="flex w-44 shrink-0 *:flex-1 *:px-1" />
      </Row>
    </>
  );
}

/** What a shot rarely needs: its words, the side it looks from while Kinemate frames it, its length, and what it looks through. */
function MoreFields({ camera, showcase, shot, selected, onChange }: FieldsProps) {
  const box = useRef<HTMLDivElement>(null);
  // They open under the card's fold: bring them in sight.
  useEffect(() => box.current?.scrollIntoView({ block: "nearest" }), []);
  const words = useTyped(shot.words ?? "", (text) => onChange({ words: text }));
  const { sides } = showcase;
  const { cycle, from, to } = camera.spanOf(shot);
  const side = SIDES[sides.findIndex((one) => sameFrom(one, shot.from))]?.[0];
  return (
    <div ref={box} className="flex flex-col">
      <textarea aria-label="Words of the shot" {...words} maxLength={TOUR_WORDS_MAX} rows={2} placeholder="Words under the title" className="field mb-1 min-h-13 w-full resize-none px-2.5 py-1.5 text-[13px] leading-snug placeholder:text-muted-foreground" />
      <Row label="Length">
        <span className={CONTROL}>
          <NumberField label="Length" value={Math.round((to - from) * 100) / 100} unit="s" least={SHOT_SECONDS.least} most={SHOT_SECONDS.most} onCommit={(seconds) => camera.put(shot.id, cycle, from, seconds)} />
        </span>
      </Row>
      <SeeThroughField shot={shot} selected={selected} onChange={onChange} />
      {camera.walk ? null : shot.camera ? (
        <Row label="View">
          <Button variant="raised" size="sm" onClick={() => onChange({ camera: undefined })}>
            <RotateCcw />
            Kinemate&rsquo;s framing
          </Button>
        </Row>
      ) : (
        <div className="flex items-start justify-between gap-3 pt-1.5 text-[13px] font-medium">
          <span className="flex h-6 items-center gap-1">
            From <span className="font-normal text-muted-foreground">{side ?? "its own side"}</span>
          </span>
          <div role="radiogroup" aria-label="Side the camera looks from" className="grid grid-cols-3 gap-0.5">
            {sides.map((from, at) => (
              <button key={SIDES[at]![0]} type="button" role="radio" aria-checked={sameFrom(from, shot.from)} aria-label={SIDES[at]![0]} title={SIDES[at]![0]} data-checked={sameFrom(from, shot.from) || undefined} onClick={() => camera.change(shot.id, { from })} className="item grid size-6 place-items-center text-[11px] text-muted-foreground">
                {SIDES[at]![1]}
              </button>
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
      { value: "off", label: "Off" },
      { value: "auto", label: "Auto" },
      ...(chosen || selected ? [{ value: "chosen", label: chosen ? (chosen.length === 1 ? "1 part" : `${chosen.length} parts`) : "Selected" }] : []),
    ],
    /** The change that a choice makes. */
    pick: (next: string): Partial<TourShot> => ({ seeThrough: next === "off" ? undefined : next === "auto" ? "auto" : (chosen ?? (selected ? [selected.path] : undefined)) }),
  };
}

/** What the shot draws see-through while it shows. While some parts are chosen, the one selected on the stage can join them. */
function SeeThroughField({ shot, selected, onChange }: Pick<FieldsProps, "shot" | "selected" | "onChange">) {
  const { chosen, value, choices, pick } = seeThroughOf(shot, selected);
  // A list holds as many parts as a view frames, at most.
  const joins = chosen && chosen.length < VIEW_PARTS_MAX && selected && !chosen.includes(selected.path) ? selected : null;
  return (
    <Row label="See through" info="Auto turns what stands in the way see-through.">
      <span className={CONTROL}>
        <Segmented size="sm" label="What the shot draws see-through" value={value} onChange={(next) => onChange(pick(next))} choices={choices} className={EVEN} />
        {joins && (
          <Tool label={`Add ${joins.name}`} render={<Button variant="quiet" size="icon-sm" onClick={() => onChange({ seeThrough: [...chosen!, joins.path] })} />}>
            <Plus />
          </Tool>
        )}
      </span>
    </Row>
  );
}
