"use client";

import { type ShotCamera, TOUR_SECONDS, TOUR_SHOTS_MAX, TOUR_TITLE_MAX, TOUR_WORDS_MAX, type TourLook, type TourMove, type TourShot, type TourTransition, VIEW_PARTS_MAX } from "@kinemate/schema";
import { cn } from "cn";
import { Clapperboard, Play, Plus, RotateCcw, Route } from "lucide-react";
import { motion, Reorder, useDragControls, useReducedMotion } from "motion/react";
import { type ReactNode, useState } from "react";
import { DeleteButton } from "@/components/delete-button";
import { BarCard, CardTop } from "@/components/model/bar-card";
import { movedIn, ReorderGrip } from "@/components/model/reorder-grip";
import { newId } from "@/components/model/views-card";
import { PickMenu } from "@/components/motion/timeline/step-card";
import { Segmented } from "@/components/segmented";
import { Keys } from "@/components/keys";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { From } from "./auto-tour";
import { TOUR_LOOKS } from "./showcase";
import { Still } from "./still";

/** The tour's name and icon, on its card and on the button that brings you to it from Model or Look. */
export const TOUR_LABEL = "Showcase tour";
export const TourIcon = Clapperboard;

/** Each camera move by its name on screen. */
export const MOVE_NAMES: Record<TourMove, string> = { push: "Push in", orbit: "Orbit", crane: "Crane up", slide: "Slide", pull: "Pull back" };
const MOVES = (Object.keys(MOVE_NAMES) as TourMove[]).map((value) => ({ value, label: MOVE_NAMES[value] }));
/** How the tour goes into a shot: the camera glides there, cuts to it, or the picture fades through dark. */
const TRANSITIONS: readonly { value: TourTransition; label: string }[] = [
  { value: "glide", label: "Glide" },
  { value: "cut", label: "Cut" },
  { value: "fade", label: "Fade" },
];
/** How a shot's camera moves and how long the shot lasts, as its row says: a shot with its own camera says whether it follows something. */
export const shotMove = (shot: TourShot) => `${shot.camera ? (shot.camera.follow ? "Follows" : "Set view") : MOVE_NAMES[shot.move]} · ${shot.seconds} s`;
/** The compass's nine places, as `compass` lays them out. */
const SIDE_NAMES = ["Back left", "Back", "Back right", "Left", "Top", "Right", "Front left", "Front", "Front right"];
/** The compass's places as arrows from the middle, for its buttons. */
const SIDE_MARKS = ["↖", "↑", "↗", "←", "●", "→", "↙", "↓", "↘"];
const sameFrom = (a: From, b: From) => a.every((part, axis) => part === b[axis]);

/** Minutes and seconds, such as 0:42. */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

type Props = {
  shots: readonly TourShot[];
  /** Whether the shots are the ones made from the motion, which nobody changed yet. */
  made: boolean;
  look: TourLook;
  /** How long one pass of the tour lasts, in seconds. */
  length: number;
  canEdit: boolean;
  /** The new shots, or null for the ones made from the motion again. */
  onShots: (shots: TourShot[] | null) => void;
  onLook: (look: TourLook) => void;
  onPlay: (from: number) => void;
  /** The cycle's steps a shot can wait for, in the order they start, with what each does. */
  steps: readonly { id: string; label: string; detail: string }[];
  /** The nine places a shot looks from, as `compass` lays them out. */
  sides: readonly From[];
  /** The part chosen on the stage, which a new shot shows, and its name. */
  selected: { path: string; name: string } | null;
  /** A picture of each shot, once taken. */
  pictures: readonly (string | undefined)[];
  /** Whether the card is open, and a way to open or shut it. The stage keeps it, so the tour's button on another page can open it. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Whether the stage shows the camera's path, and a way to show it or not. */
  path: boolean;
  onPath: (on: boolean) => void;
  /** Where the camera stands now, as a pose for the camera of a shot, in mm. */
  viewFor: (shot: TourShot) => ShotCamera["start"] | null;
  /** What a shot's camera can follow, by id or path, with its name: also the part it follows `now` and the part `selected`, when a group moves them. */
  followChoices: (now: string | undefined, selected: Props["selected"]) => readonly { value: string; label: string; detail?: string }[];
};

/**
 * The Tour button in the stage's bar, and its card: the shots of the showcase tour in order, each
 * with its picture, what it shows and its camera move. A click opens a shot to change its title,
 * words, move, side, step and length; its grip moves it. Play starts the tour from the top or from
 * one shot. The look picks how the tour shows. The first tour is made from the motion; the first
 * change keeps a copy of it, and Reset makes it from the motion again. Undo takes back any change.
 */
export function TourCard({ shots, made, look, length, canEdit, onShots, onLook, onPlay, steps, sides, selected, pictures, open, onOpenChange: openCard, path, onPath, viewFor, followChoices }: Props) {
  const [opened, setOpened] = useState<string | null>(null);
  /** The card makes way for the tour it starts. */
  const play = (from: number) => {
    openCard(false);
    onPlay(from);
  };
  const change = (id: string, next: Partial<TourShot>) => onShots(shots.map((shot) => (shot.id === id ? tidy({ ...shot, ...next }) : shot)));
  const add = () => {
    const at = opened ? shots.findIndex((shot) => shot.id === opened) + 1 : shots.length;
    const shot: TourShot = { id: newId(), title: selected?.name.slice(0, TOUR_TITLE_MAX) ?? "New shot", from: sides[8]!, move: "push", seconds: 5, ...(selected && { parts: [selected.path] }) };
    onShots([...shots.slice(0, at), shot, ...shots.slice(at)]);
    setOpened(shot.id);
  };
  return (
    <BarCard label={TOUR_LABEL} icon={<TourIcon size={16} />} className="flex w-[25rem] flex-col p-0" open={open} onOpenChange={openCard}>
      <div className="flex items-center pr-1.5">
        <div className="min-w-0 flex-1">
          <CardTop
            title={TOUR_LABEL}
            tag={<Tag className="tabular-nums">{`${shots.length} shots · ${clock(length)}`}</Tag>}
            info={made ? "Made from the motion: one shot of each thing that moves. Change any shot to make it your own." : "The cycle plays on while the camera goes from shot to shot. Press S to start or stop it."}
          />
        </div>
        {canEdit && !made && (
          <DeleteButton
            label="Make the tour from the motion again"
            submitLabel="Make again"
            title="Make the tour from the motion again?"
            description="One shot of each thing that moves, in cycle order."
            onDelete={async () => onShots(null)}
            done="Tour made from the motion again"
            icon={<RotateCcw />}
          >
            Your shots go. Undo brings them back.
          </DeleteButton>
        )}
      </div>
      <div className="flex items-center gap-2 px-3 pb-2">
        <span className="text-[13px] text-muted-foreground">Look</span>
        <Segmented size="sm" label="Look of the tour" value={look} onChange={onLook} choices={TOUR_LOOKS} className="ml-auto" />
      </div>
      <ScrollArea className="max-h-[min(26rem,55vh)] border-t" viewport={<motion.div layoutScroll />}>
        <Reorder.Group axis="y" as="ol" aria-label="Shots" values={[...shots]} onReorder={canEdit ? onShots : () => {}} className="flex flex-col px-1.5 py-1">
          {shots.map((shot, at) => (
            <ShotRow
              key={shot.id}
              shot={shot}
              at={at}
              picture={pictures[at]}
              step={steps.find((step) => step.id === shot.step)?.label}
              canEdit={canEdit}
              open={opened === shot.id}
              onOpen={() => setOpened(opened === shot.id ? null : shot.id)}
              onPlay={() => play(at)}
              onMove={(by) => {
                const next = movedIn(shots, at, by);
                if (next) onShots(next);
              }}
              onRemove={shots.length > 1 ? () => onShots(shots.filter((other) => other.id !== shot.id)) : undefined}
            >
              <ShotFields shot={shot} steps={steps} sides={sides} selected={selected} viewFor={viewFor} followChoices={followChoices} onChange={(next) => change(shot.id, next)} />
            </ShotRow>
          ))}
        </Reorder.Group>
      </ScrollArea>
      <div className="flex items-center gap-1.5 border-t p-2">
        {canEdit && (
          <Button variant="raised" size="sm" onClick={add} disabled={shots.length >= TOUR_SHOTS_MAX} className="pl-2">
            <Plus size={14} />
            {selected ? "Add shot of part" : "Add shot"}
          </Button>
        )}
        <Button
          variant="quiet"
          size="sm"
          aria-pressed={path}
          onClick={() => {
            openCard(false);
            onPath(!path);
          }}
          className="pl-2"
        >
          <Route size={14} />
          Camera path
        </Button>
        <Button size="sm" onClick={() => play(0)} className="ml-auto pl-2">
          <Play size={14} />
          Play tour
          <Keys id="tour" className="text-current opacity-60" />
        </Button>
      </div>
    </BarCard>
  );
}

/** A shot without the fields that have nothing in them, as the file keeps it. */
function tidy(shot: TourShot): TourShot {
  const { words, parts, step, camera, transition, ...rest } = shot;
  return { ...rest, ...(words?.trim() && { words }), ...(parts?.length && { parts }), ...(step && { step }), ...(camera && { camera }), ...(transition && transition !== "glide" && { transition }) };
}

type RowProps = {
  shot: TourShot;
  at: number;
  picture?: string;
  /** What the shot's step does, if it waits for one: the row says so when the shot has no words. */
  step?: string;
  canEdit: boolean;
  open: boolean;
  onOpen: () => void;
  onPlay: () => void;
  onMove: (by: -1 | 1) => void;
  /** Removes it: not for the last shot. */
  onRemove?: () => void;
  children: ReactNode;
};

/** One shot: its grip, number and picture, its title and what it shows, its move and length, and Play and Remove. A click opens its fields under it. */
function ShotRow({ shot, at, picture, step, canEdit, open, onOpen, onPlay, onMove, onRemove, children }: RowProps) {
  const drag = useDragControls();
  const still = useReducedMotion();
  const [lifted, setLifted] = useState(false);
  const shows = shot.words ?? step ?? (shot.parts ? "Chosen parts" : "Whole machine");
  return (
    <Reorder.Item value={shot} as="li" dragListener={false} dragControls={drag} drag={canEdit ? "y" : false} transition={still ? { duration: 0 } : undefined} onDragStart={() => setLifted(true)} onDragEnd={() => setLifted(false)} className={cn("flex flex-col", lifted && "bg-popover")}>
      <div className="flex h-12 items-center gap-1">
        {canEdit && <ReorderGrip name={shot.title} drag={drag} onMove={onMove} />}
        <button type="button" aria-expanded={open} onClick={onOpen} className={cn("focus-ring item flex h-11 min-w-0 flex-1 items-center gap-2.5 px-1.5 text-left", !canEdit && "pl-1.5")}>
          <span className="w-3.5 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums">{at + 1}</span>
          <Still picture={picture} className="aspect-video w-14" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[13px] font-medium">{shot.title}</span>
            <span className="truncate text-xs text-muted-foreground">{shows}</span>
          </span>
          <Tag className="shrink-0 text-[10.5px] text-muted-foreground tabular-nums">{shotMove(shot)}</Tag>
        </button>
        <Tooltip>
          <TooltipTrigger aria-label={`Play from ${shot.title}`} render={<Button variant="quiet" size="icon-sm" onClick={onPlay} />}>
            <Play size={14} />
          </TooltipTrigger>
          <TooltipContent side="top">Play from here</TooltipContent>
        </Tooltip>
        {canEdit && onRemove && (
          <DeleteButton label={`Remove ${shot.title}`} submitLabel="Remove shot" title={`Remove ${shot.title}?`} description="A shot of the showcase tour." onDelete={async () => onRemove()} done={`Removed ${shot.title}`}>
            Undo brings it back.
          </DeleteButton>
        )}
      </div>
      {open && <div className="pane mb-1.5 ml-6 flex flex-col gap-2 px-2.5 py-2.5">{canEdit ? children : <p className="text-[13px] text-muted-foreground">{shot.words ?? "No words."}</p>}</div>}
    </Reorder.Item>
  );
}

/** A label on the left and its control on the right, as on the step's card. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-7 items-center gap-2">
      <span className="w-18 shrink-0 text-xs text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">{children}</div>
    </div>
  );
}

/** What a shot shows: the whole machine, its step's parts, or parts you chose. */
type Shows = "machine" | "step" | "parts";

/**
 * What a shot draws see-through while it shows: nothing, the parts in the way of what it looks at,
 * found for the whole shot, or parts you chose, starting with the one selected on the stage. While
 * some are chosen, the selected part can join them.
 */
function SeeThroughField({ shot, selected, onChange }: Pick<FieldsProps, "shot" | "selected" | "onChange">) {
  const chosen = Array.isArray(shot.seeThrough) ? shot.seeThrough : null;
  const value = shot.seeThrough === "auto" ? "auto" : chosen ? "chosen" : "off";
  const choices = [{ value: "off" as const, label: "Off" }, { value: "auto" as const, label: "Auto" }, ...(chosen || selected ? [{ value: "chosen" as const, label: chosen ? "Chosen" : "Selected" }] : [])];
  const pick = (next: typeof value) => onChange({ seeThrough: next === "off" ? undefined : next === "auto" ? "auto" : (chosen ?? (selected ? [selected.path] : undefined)) });
  // A list holds as many parts as a view frames, at most.
  const joins = chosen && chosen.length < VIEW_PARTS_MAX && selected && !chosen.includes(selected.path) ? selected : null;
  return (
    <>
      <Segmented size="sm" label="What the shot draws see-through" value={value} onChange={pick} choices={choices} />
      {chosen && <span className="truncate text-xs text-muted-foreground">{chosen.length === 1 ? "1 part" : `${chosen.length} parts`}</span>}
      {joins && (
        <Tooltip>
          <TooltipTrigger aria-label={`Add ${joins.name} to see through`} render={<Button variant="quiet" size="icon-sm" onClick={() => onChange({ seeThrough: [...chosen!, joins.path] })} />}>
            <Plus size={14} />
          </TooltipTrigger>
          <TooltipContent side="top">Add the selected part</TooltipContent>
        </Tooltip>
      )}
    </>
  );
}

type FieldsProps = Pick<Props, "steps" | "sides" | "selected" | "viewFor" | "followChoices"> & { shot: TourShot; onChange: (next: Partial<TourShot>) => void };

/**
 * The fields of an open shot: its title and words, its view, camera move, side, how the tour goes
 * into it, its step, what it draws see-through, what it shows, and how long it stays. A shot whose start or end was set from the view has its own camera: it
 * dollies between them, and may follow a thing, so the move, side and what it shows step aside.
 */
function ShotFields({ shot, steps, sides, selected, viewFor, followChoices, onChange }: FieldsProps) {
  const camera = shot.camera;
  const shows: Shows = shot.parts ? "parts" : shot.step ? "step" : "machine";
  const showsChoices = [
    { value: "machine" as const, label: "Machine" },
    ...(shot.step ? [{ value: "step" as const, label: "Its step" }] : []),
    ...(shot.parts || selected ? [{ value: "parts" as const, label: shot.parts ? "Chosen" : "Selected" }] : []),
  ];
  const show = (next: Shows) => {
    if (next === "parts") return onChange({ parts: shot.parts ?? (selected ? [selected.path] : undefined) });
    onChange({ parts: undefined, ...(next === "machine" && { step: shot.step }) });
  };
  return (
    <>
      <Field label="Title">
        <Input aria-label="Title of the shot" defaultValue={shot.title} maxLength={TOUR_TITLE_MAX} className="h-7" onBlur={(event) => event.target.value.trim() && event.target.value !== shot.title && onChange({ title: event.target.value.trim() })} />
      </Field>
      <Field label="Words">
        <textarea
          aria-label="Words of the shot"
          defaultValue={shot.words ?? ""}
          maxLength={TOUR_WORDS_MAX}
          rows={2}
          placeholder="What to watch for"
          className="field min-h-12 w-full resize-none px-2.5 py-1.5 text-[13px] leading-snug placeholder:text-muted-foreground"
          onBlur={(event) => event.target.value !== (shot.words ?? "") && onChange({ words: event.target.value })}
        />
      </Field>
      <Field label="View">
        <ViewButtons shot={shot} viewFor={viewFor} onChange={onChange} />
      </Field>
      {camera ? (
        <Field label="Follow">
          <PickMenu
            label="What the camera follows"
            value={camera.follow ?? ""}
            options={[{ value: "", label: "Nothing: the camera keeps its path" }, ...followChoices(camera.follow, selected)]}
            disabled={false}
            onChange={(follow) => onChange({ camera: { start: camera.start, end: camera.end, ...(follow && { follow }) } })}
            className="w-full"
          />
        </Field>
      ) : (
        <>
          <Field label="Camera">
            <PickMenu label="Camera move" value={shot.move} options={MOVES} disabled={false} onChange={(move) => onChange({ move: move as TourMove })} className="w-full" />
          </Field>
          <Field label="From">
        <div role="radiogroup" aria-label="Side the camera looks from" className="grid grid-cols-3 gap-0.5">
          {sides.map((side, at) => (
            <Tooltip key={SIDE_NAMES[at]}>
              <TooltipTrigger
                render={<button type="button" role="radio" aria-checked={sameFrom(side, shot.from)} aria-label={SIDE_NAMES[at]} onClick={() => onChange({ from: side })} className="focus-ring item grid size-6 place-items-center text-[11px] text-muted-foreground aria-checked:text-foreground" />}
              >
                {SIDE_MARKS[at]}
              </TooltipTrigger>
              <TooltipContent side="top">{SIDE_NAMES[at]}</TooltipContent>
            </Tooltip>
          ))}
        </div>
            <span className="text-xs text-muted-foreground">{SIDE_NAMES[sides.findIndex((side) => sameFrom(side, shot.from))] ?? "Kinora's side"}</span>
          </Field>
        </>
      )}
      <Field label="Way in">
        <Segmented size="sm" label="How the tour goes into the shot" value={shot.transition ?? "glide"} onChange={(transition) => onChange({ transition })} choices={TRANSITIONS} />
      </Field>
      <Field label="Step">
        <PickMenu
          label="The step it waits for"
          value={shot.step ?? ""}
          options={[{ value: "", label: "None: right after the shot before" }, ...steps.map(({ id, label, detail }) => ({ value: id, label, detail }))]}
          disabled={false}
          onChange={(step) => onChange({ step: step || undefined })}
          className="w-full"
        />
      </Field>
      <Field label="See through">
        <SeeThroughField shot={shot} selected={selected} onChange={onChange} />
      </Field>
      {!camera && (
        <Field label="Shows">
          <Segmented size="sm" label="What the shot shows" value={shows} onChange={show} choices={showsChoices} />
        </Field>
      )}
      <Field label="Length">
        <Input
          aria-label="Seconds the shot stays"
          type="number"
          min={TOUR_SECONDS.least}
          max={TOUR_SECONDS.most}
          step={1}
          defaultValue={shot.seconds}
          className="h-7 w-16 tabular-nums"
          onBlur={(event) => {
            const seconds = Math.round(Number(event.target.value));
            if (seconds >= TOUR_SECONDS.least && seconds <= TOUR_SECONDS.most && seconds !== shot.seconds) onChange({ seconds });
            else event.target.value = String(shot.seconds);
          }}
        />
        <span className="text-xs text-muted-foreground">s, after the camera gets there</span>
      </Field>
    </>
  );
}

/**
 * Set start and Set end: the camera's place now becomes where the shot starts or ends, and the other
 * end stays, or is the same place for a shot with no camera yet. Auto gives the framing back.
 */
function ViewButtons({ shot, viewFor, onChange }: Pick<FieldsProps, "shot" | "viewFor" | "onChange">) {
  const set = (end: "start" | "end") => {
    const here = viewFor(shot);
    if (!here) return;
    const before = shot.camera;
    onChange({ camera: { start: before?.start ?? here, end: before?.end ?? here, ...(before?.follow && { follow: before.follow }), [end]: here } });
  };
  return (
    <>
      {(["start", "end"] as const).map((end) => (
        <Tooltip key={end}>
          <TooltipTrigger render={<Button variant="raised" size="sm" onClick={() => set(end)} />}>{end === "start" ? "Set start" : "Set end"}</TooltipTrigger>
          <TooltipContent side="top">{end === "start" ? "Start from this view" : "End from this view"}</TooltipContent>
        </Tooltip>
      ))}
      {shot.camera && (
        <Tooltip>
          <TooltipTrigger aria-label="Frame the shot by itself again" render={<Button variant="quiet" size="icon-sm" onClick={() => onChange({ camera: undefined })} />}>
            <RotateCcw size={14} />
          </TooltipTrigger>
          <TooltipContent side="top">Frame it by itself again</TooltipContent>
        </Tooltip>
      )}
    </>
  );
}
