"use client";

import { AWAY, type Belt, carriedThings, type ChosenStep, GROUND, type Group, type MotionFile, type MotionStep, moveFrom, moveSpeeds, moveTime, ownerOf, type PROFILES, type Start, startOfCycle, type StepSeeThrough, type Timing, waitingOn, waitsFor } from "@kinemate/schema";
import { cn } from "cn";
import { Check, ChevronDown, Lock, type LucideIcon, ScanEye, Sparkles, Trash2 } from "lucide-react";
import { type ReactNode, useId } from "react";
import { ActionButton } from "@/components/action-button";
import { SparklesIcon } from "@/components/icons/sparkles";
import { EVEN, Info } from "@/components/look/parts";
import { DetailsCard } from "@/components/model/details-card";
import { PanelHead } from "@/components/model/panel";
import { CARD_FOOT } from "@/components/model/stage-card";
import { Tool } from "@/components/model/stage-tools";
import { NumberField } from "@/components/number-field";
import { Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger, itemClass } from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AGENT } from "@/lib/agent";
import { GLIDE } from "@/lib/glide";
import { without } from "@/lib/without";
import { KIND_ICONS } from "../proposal-view";
import { ApprovedMark } from "./approve-check";
import { Field, Stack } from "./field";
import { NUDGE, waiting } from "./layout";
import { ProfileGraph } from "./profile-graph";
import { factOf, kindOf, shortWhy, startedBy } from "./step-facts";
import { round, type wordsFor } from "./words";

type Words = ReturnType<typeof wordsFor>;
type Profile = keyof typeof PROFILES | "own";
const PROFILE_CHOICES = [
  { value: "air", label: "Air" },
  { value: "smooth", label: "Smooth" },
  { value: "even", label: "Even" },
  { value: "own", label: "Own" },
] as const;

/** What a slide or turn carries: nothing, or what it reaches, which it lifts and brings back or pushes and leaves. */
const CARRY_CHOICES = [
  { value: "no", label: "None" },
  { value: "lifts", label: "Lifts" },
  { value: "pushes", label: "Pushes" },
] as const;

/** How a step starts: first, or after or with another step. */
type Rule = "first" | "after" | "with";
const RULES = [
  { value: "first", label: "First" },
  { value: "after", label: "After" },
  { value: "with", label: "With" },
] as const;
const ruleOf = (start: Start): Rule => ("first" in start ? "first" : "after" in start ? "after" : "with");
/** The start rule for `rule`, following `other` and waiting `wait` seconds. */
function startFor(rule: Rule, other: string | undefined, wait: number): Start {
  return waiting(rule === "first" || !other ? { first: true } : rule === "after" ? { after: other } : { with: other }, wait);
}

/** A number of the card, over the whole width of its place. */
const WHOLE = "w-full";

/**
 * The chosen step's card, in the details panel. First what moves, why, what it does and when in the cycle, then when
 * it runs: its start rule, the step it follows, its wait and its time. Then, for a move, how far it goes, its top speed (type it and
 * the time follows) and how it speeds up and slows down, as a graph with two corners to drag. Then
 * the steps it sets going: a click on one chooses it (`onChoose`). Last, what holds for its group in
 * all its steps. No lines split the card: its parts stand apart by space, as on the Look card,
 * and only the foot has one. A time Kinora guessed is marked until you confirm or change it. Each edit is one
 * change, saved at once and undone with Undo. Read-only for a draft or in a window that doesn't
 * build: `onChange` is then undefined. The card comes when a step is chosen and goes when none
 * is (inside `AnimatePresence`); from one step to the next it stays and what is in it changes softly.
 *
 * **Approve step**, at its foot, approves the step or takes the approval away; on a draft it takes
 * the step into the saved motion first. An edit to its time, travel or profile takes the approval
 * away. The trash in its title deletes the step, with no question: Undo brings it back.
 *
 * **Chat with Kinora**, at its foot, opens the chat with this step as a chip above the box, so you
 * can ask Kinora to change it in your own words. Only in a window that builds: `onAsk` is undefined
 * elsewhere.
 *
 * Parts Kinora named to turn see-through while the step plays show in a list, with its reason:
 * Accept turns them see-through, Remove takes them off (`onGlass`).
 *
 * A pass shows who takes the carried thing, and the station it shows up at when it comes back into
 * the machine. A move also shows what its group is mounted on, and from where on its travel it
 * carries what stands on it, which holds for all its steps (`onFound`). A
 * run shows what its belt is mounted on the same way.
 */
export function StepCard({
  motion,
  timing,
  step,
  words,
  onChange,
  onFound,
  onChoose,
  onApprove,
  onDelete,
  onAsk,
  onGlass,
  onClose,
  onFrame,
  readOnlyWhy,
}: {
  motion: MotionFile;
  timing: Timing;
  step: MotionStep;
  words: Words;
  onChange?: (step: MotionStep) => void;
  /** Changes the step's group or belt itself: what it is mounted on, and from where a group carries. */
  onFound?: (found: Group | Belt) => void;
  /** Chooses another step, from the ones this step sets going. */
  onChoose?: (step: MotionStep) => void;
  onApprove?: (on: boolean) => void;
  onDelete?: () => void;
  onAsk?: (steps: ChosenStep[]) => void;
  /** Accepts the parts Kinora named to see through, or removes them (null). */
  onGlass?: (glass: StepSeeThrough | null) => void;
  onClose: () => void;
  /** Tells the time in the cycle on each frame, for the live line on the speed graph. */
  onFrame?: (frame: (seconds: number) => void) => () => void;
  readOnlyWhy?: string;
}) {
  const off = !onChange;
  /** Your edit: you set the step now. A new time is no longer Kinora's guess. */
  const edit = (next: Partial<MotionStep>) => {
    const changed = { ...step, ...next, by: "you" } as MotionStep;
    if ("time" in next) delete changed.guess;
    onChange?.(changed);
  };
  const group = step.do === "move" ? motion.groups.find((found) => found.id === step.group) : undefined;
  const travel = group && group.kind !== "carried" ? group : undefined;
  /** What the step moves or runs that can be mounted on a slide or turn: its group, or its belt. */
  const mountable = travel ?? (step.do === "run" ? motion.belts.find((found) => found.id === step.belt) : undefined);
  const unit = travel?.kind === "turn" ? "°" : "mm";
  const from = moveFrom(motion, timing.times, step.id);
  const distance = step.do === "move" ? Math.abs(step.to - from) : 0;
  const profile = step.do === "move" ? step.profile : "even";
  const speeds = moveSpeeds(distance, step.time, profile);
  const named: Profile = typeof profile === "string" ? profile : "own";
  const Icon = KIND_ICONS[kindOf(motion, step)];
  const { start, end } = timing.times.get(step.id)!;

  const blocked = waitingOn(motion.steps, step.id);
  /** The steps this one may follow: none that waits for it. */
  const others = motion.steps.filter((other) => other.id !== step.id && !blocked.has(other.id));
  const rule = ruleOf(step.start);
  const followed = waitsFor(step.start);
  const wait = step.start.wait ?? 0;
  const name = words.nameOf(ownerOf(step));
  /** What a group can be mounted on, and what can hold a carried thing: every slide, turn and belt. */
  const holders = [...motion.groups.filter((found) => found.kind !== "carried"), ...motion.belts].map((found) => ({ value: found.id, label: found.name, icon: KIND_ICONS["kind" in found ? found.kind : "belt"] }));
  /** The other carried things, which can hold this one too, such as its pallet. */
  const otherThings = step.do === "pass" ? carriedThings(motion.groups).filter((found) => found.id !== step.thing).map((found) => ({ value: found.id, label: found.name, icon: KIND_ICONS.carried })) : [];
  const fact = factOf(motion, step, from, words.holderOf);
  /** A short reason stands under the name, and a long one last, with the room it needs. */
  const why = shortWhy(step);
  const started = startedBy(motion.steps, timing, step.id);
  const help = <Info label="this step">Drag its bar to move it. Pull its right edge to set its time. Shift and the arrow keys nudge it.</Info>;

  return (
    <DetailsCard aria-label={`Step: ${words.what(step)}`}>
      {/* The name stands on the line of every panel's title, and the reason hangs under it. */}
      <PanelHead close="Close the step" onClose={onClose} className="h-auto min-h-10 items-start py-1.5">
        <Icon aria-hidden size={14} className="mt-[7px] shrink-0" />
        <div className="min-w-0 flex-1 pt-[5px]">
          <div className="flex items-center gap-0.5">
            <h2 title={name} className="min-w-0 truncate text-(length:--fs-name) leading-4.5 font-semibold">
              {name}
            </h2>
            {!why && <span className="-my-1">{help}</span>}
          </div>
          {why && (
            <div className="flex items-start gap-0.5 text-muted-foreground">
              <p title={why} className="line-clamp-2 min-w-0 leading-4.5">
                {why}
              </p>
              <span className="-my-px">{help}</span>
            </div>
          )}
        </div>
        {onDelete && (
          <Tool label="Delete the step" shortcut="deleteStep" render={<Button variant="quiet" size="icon-sm" onClick={onDelete} className="hover:text-bad" />}>
            <Trash2 className="size-3.5" />
          </Tool>
        )}
      </PanelHead>
      {/* A new step starts with fresh fields: what you were typing belonged to the step before. No line under the title, as on every card on the stage. */}
      <ScrollArea key={step.id} fade className="min-h-0 flex-auto" viewportClassName="card-fresh">
        <div className="card-fields flex flex-col gap-3 px-3 pt-1 pb-3.5">
          {readOnlyWhy && (
            <p className="-mb-1 flex gap-1.5 leading-4 text-muted-foreground">
              <Lock aria-hidden size={12} className="mt-0.5 shrink-0" />
              {readOnlyWhy}
            </p>
          )}
          <dl className="grid grid-cols-2 gap-x-2">
            <Fact name={fact.name}>{fact.value}</Fact>
            <Fact name="When">
              {round(start)} → {round(end)} s
            </Fact>
          </dl>
          <div className="flex flex-col gap-1.5">
            <Field label="Starts" short>
              <Segmented size="sm" label="Starts" value={rule} disabled={off || others.length === 0} onChange={(next) => edit({ start: startFor(next, followed ?? others[0]?.id, wait) })} className={EVEN} choices={RULES} />
            </Field>
            {followed !== undefined && (
              <div className="pl-14">
                <StepMenu motion={motion} timing={timing} words={words} steps={others} value={followed} disabled={off} onChange={(other) => edit({ start: startFor(rule, other, wait) })} />
              </div>
            )}
            <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
              <Stack label="Wait">
                <NumberField label="Wait" value={wait} unit="s" disabled={off} onCommit={(value) => edit({ start: waiting(step.start, value) })} className={WHOLE} />
              </Stack>
              <Stack label="Time" mark={step.guess && <Tag>guess</Tag>}>
                {/* Kinora's guess has its check inside the field, after the unit. */}
                <span data-guess={(step.guess && !off) || undefined} className="relative flex">
                  <NumberField label="Time" value={step.time} unit="s" least={NUDGE} disabled={off} onCommit={(time) => edit({ time })} className={WHOLE} />
                  {step.guess && !off && (
                    <Tool label={`Confirm ${AGENT}’s guess`} render={<Button variant="quiet" size="icon-sm" onClick={() => edit({ time: step.time })} className="absolute top-0.5 right-0.5 size-6" />}>
                      <Check className="size-3.5" />
                    </Tool>
                  )}
                </span>
              </Stack>
              {travel && step.do === "move" && (
                <Stack label={travel.kind === "turn" ? "Angle" : "Stroke"}>
                  <NumberField label={travel.kind === "turn" ? "Angle" : "Stroke"} value={step.to} unit={unit} most={travel.kind === "turn" && travel.spins ? undefined : travel.travel} disabled={off} onCommit={(to) => edit({ to })} className={WHOLE} />
                </Stack>
              )}
              {step.do === "move" && (
                <Stack label="Top speed" info="Type a speed and the time follows.">
                  <NumberField
                    label="Top speed"
                    value={speeds.top}
                    unit={`${unit}/s`}
                    least={0.01}
                    disabled={off || distance === 0}
                    onCommit={(top) => edit({ time: Number(Math.max(NUDGE, moveTime(distance, top, profile)).toFixed(2)) })}
                    className={WHOLE}
                  />
                </Stack>
              )}
            </div>
          </div>
          {step.do === "move" && (
            <div className="flex flex-col">
              <div className="flex h-6 items-center gap-0.5 text-muted-foreground">
                Profile
                <Info label="Profile">How the move speeds up and slows down. Drag a corner for your own.</Info>
                <span className="ml-auto truncate text-(length:--fs-note) tabular-nums">{speeds.speedUp ? `speeds up at ${round(speeds.speedUp)} ${unit}/s²` : "one speed"}</span>
              </div>
              <Segmented size="sm" label="Profile" value={named} onChange={(next) => next !== "own" && edit({ profile: next })} className={EVEN} choices={PROFILE_CHOICES} disabled={off} />
              <div className="pt-2.5">
                <ProfileGraph profile={profile} time={step.time} distance={distance} unit={unit} disabled={off} start={start} onFrame={onFrame} onChange={(own) => edit({ profile: own })} />
              </div>
            </div>
          )}
          {step.do === "pass" && (
            <div className="flex flex-col">
              <Field label="Passes to" info="Who holds it from the moment this step starts. It keeps its place as it changes hands. On another carried thing, such as its pallet, it goes wherever that goes. On the ground it stays where it is; away, it leaves the machine and fades out.">
                <PickMenu
                  label="Passes to"
                  value={step.to}
                  disabled={off}
                  onChange={(to) => edit({ to })}
                  className={WHOLE}
                  options={[...holders, ...otherThings, { value: GROUND, label: "The ground" }, { value: AWAY, label: "Away" }]}
                />
              </Field>
              {step.to !== AWAY && (
                <Field label="Shows up at" info="For a thing that comes back into the machine: the station it shows up at, fading in. Leave it where it is for a thing that only changes hands.">
                  <PickMenu
                    label="Shows up at"
                    value={step.at ?? ""}
                    disabled={off}
                    onChange={(at) => onChange?.({ ...without(step, "at"), ...(at && { at }), by: "you" })}
                    className={WHOLE}
                    options={[{ value: "", label: "Where it is" }, ...motion.stations.map((station) => ({ value: station.name, label: station.name }))]}
                  />
                </Field>
              )}
            </div>
          )}
          {started.length > 0 && (
            <Part title="What it starts">
              <ul className="-mx-1.5 flex flex-col">
                {started.map((next) => (
                  <StartedStep key={next.id} motion={motion} timing={timing} words={words} step={next} onChoose={onChoose} />
                ))}
              </ul>
            </Part>
          )}
          {mountable && (
            <Part title={`${travel ? "This group" : "This belt"}, in all its steps`}>
              <Field
                label="Mounted on"
                info={
                  travel
                    ? "A group mounted on another moves with it, such as a gripper on its lift. This holds for the group, in all its steps."
                    : "A belt mounted on a slide or turn moves with it, and so does what rides on it, such as a conveyor section on a lift. This holds for the belt, in all its steps."
                }
              >
                <PickMenu
                  label="Mounted on"
                  value={mountable.on ?? ""}
                  disabled={!onFound}
                  onChange={(on) => onFound?.({ ...without(mountable, "on"), ...(on && { on }) })}
                  className={WHOLE}
                  options={[{ value: "", label: "Nothing" }, ...holders.filter((found) => found.value !== mountable.id && motion.groups.some((other) => other.id === found.value))]}
                />
              </Field>
              {travel && (
                <>
                  <Field
                    label="Carries"
                    info="What it takes along, from the point where it meets it. Lifts: a lifter takes the thing up, and on its way back sets it down at that point, on what held it before. Pushes: a pusher takes the thing along, and leaves it where it pushed it the moment it goes back. This holds for the group, in all its steps."
                  >
                    <Segmented
                      size="sm"
                      label="Carries what stands on it"
                      value={travel.carries?.way ?? (travel.carries ? "lifts" : "no")}
                      disabled={!onFound}
                      onChange={(next) => onFound?.({ ...without(travel, "carries"), ...(next !== "no" && { carries: { from: travel.carries?.from ?? 0, ...(next === "pushes" && { way: next }) } }) })}
                      className={EVEN}
                      choices={CARRY_CHOICES}
                    />
                  </Field>
                  {travel.carries && (
                    <Field label="Meets it at" info="How far along its travel it is when it touches what it carries. A pop-up that rises 10 mm before it reaches the pallet meets it at 10.">
                      <NumberField label="Meets it at" value={travel.carries.from} unit={unit} most={travel.travel} disabled={!onFound} onCommit={(from) => onFound?.({ ...travel, carries: { ...travel.carries!, from } })} className={WHOLE} />
                    </Field>
                  )}
                  <Field label="Starts at" info="Where it stands as the cycle starts. The drawing may show it somewhere else, such as a stopper drawn down that is up when the cycle starts. This holds for the group, in all its steps.">
                    <NumberField
                      label="Starts at"
                      value={startOfCycle(travel)}
                      unit={unit}
                      most={travel.kind === "turn" && travel.spins ? undefined : travel.travel}
                      disabled={!onFound}
                      onCommit={(at) => onFound?.({ ...without(travel, "startsAt"), ...(at !== travel.modelledAt && { startsAt: at }) })}
                      className={WHOLE}
                    />
                  </Field>
                </>
              )}
              {!("kind" in mountable) && (
                <Field label="Speed" info="How fast the belt carries. Each thing rides at this speed and waits at its station once it gets there. At 0, each thing takes the whole run to reach its station. This holds for the belt, in all its runs.">
                  <NumberField label="Speed" value={mountable.speed ?? 0} unit="mm/s" disabled={!onFound} onCommit={(speed) => onFound?.({ ...without(mountable, "speed"), ...(speed > 0 && { speed }) })} className={WHOLE} />
                </Field>
              )}
            </Part>
          )}
          {step.seeThrough && <SeeThroughList glass={step.seeThrough} onGlass={onGlass} />}
          {step.why && !why && <Reason>{step.why}</Reason>}
        </div>
      </ScrollArea>
      {(onAsk || onApprove) && (
        <div className={CARD_FOOT}>
          {onApprove && (
            <Button
              variant="raised"
              size="sm"
              aria-pressed={step.approved !== undefined}
              aria-label="Approve step"
              title={step.approved ? `Approved by ${step.approved.by}. Click to take it back.` : "Approve this step"}
              className="flex-1"
              onClick={() => onApprove(!step.approved)}
            >
              <ApprovedMark state={step.approved ? "all" : "none"} small />
              {step.approved ? "Approved" : "Approve step"}
            </Button>
          )}
          {onAsk && (
            <ActionButton icon={SparklesIcon} variant="raised" size="sm" className="flex-1" onClick={() => onAsk([{ id: step.id, words: `${name}: ${words.does(step, from).words}` }])}>
              Chat with {AGENT}
            </ActionButton>
          )}
        </div>
      )}
    </DetailsCard>
  );
}

/** One fact under the title: its small name, and what it is. A long one wraps, never cut. */
function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="text-(length:--fs-note) leading-4 text-muted-foreground">{name}</dt>
      <dd className="text-(length:--fs-name) leading-4.5 font-semibold break-words tabular-nums">{children}</dd>
    </div>
  );
}

/** Rows that belong together, under a quiet title. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col">
      <p id={id} className="flex h-6 items-center text-muted-foreground">
        {title}
      </p>
      {children}
    </section>
  );
}

/** A step this one sets going: what moves, why or what it does, and when. A click chooses it. */
function StartedStep({ motion, timing, words, step, onChoose }: { motion: MotionFile; timing: Timing; words: Words; step: MotionStep; onChoose?: (step: MotionStep) => void }) {
  const Icon = KIND_ICONS[kindOf(motion, step)];
  const name = words.nameOf(ownerOf(step));
  const does = words.does(step, moveFrom(motion, timing.times, step.id)).words;
  return (
    <li>
      <button type="button" title={`${name}: ${does}`} disabled={!onChoose} onClick={() => onChoose?.(step)} className="card-row flex h-6.5 w-full items-center gap-2 px-1.5 text-left">
        <Icon aria-hidden size={12} className="shrink-0" />
        <span className="max-w-[60%] shrink-0 truncate font-medium">{name}</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{shortWhy(step) ?? does}</span>
        <span className="shrink-0 text-(length:--fs-note) text-muted-foreground tabular-nums">{round(timing.times.get(step.id)!.start)} s</span>
      </button>
    </li>
  );
}

/** Why, in Kinora's own words. */
function Reason({ children }: { children: string }) {
  return (
    <p className="flex gap-1.5 leading-4.5 text-muted-foreground">
      <Sparkles aria-hidden size={12} className="mt-[3px] shrink-0" />
      <span>
        <span className="font-medium text-foreground">{AGENT}:</span> {children}
      </span>
    </p>
  );
}

/** A part's own name: the last piece of its path. */
const partName = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;

/**
 * The parts that turn see-through while the step plays, as Kinora named them, with its reason. While
 * they are only proposed, Accept turns them on; Remove takes them off either way.
 */
function SeeThroughList({ glass, onGlass }: { glass: StepSeeThrough; onGlass?: (glass: StepSeeThrough | null) => void }) {
  return (
    <section aria-label="See-through while it plays" className="flex flex-col gap-1.5">
      <p className="flex h-6 items-center gap-1.5 text-muted-foreground">
        <ScanEye aria-hidden size={14} className="shrink-0" />
        See-through while it plays
        <Tag className="ml-auto">{glass.accepted ? "accepted" : "proposed"}</Tag>
      </p>
      <ul className="pane flex flex-col px-2.5 py-1.5 leading-5">
        {glass.parts.map((path) => (
          <li key={path} title={path} className="truncate">
            {partName(path)}
          </li>
        ))}
      </ul>
      <Reason>{glass.why}</Reason>
      {onGlass && (
        <div className="flex gap-1.5">
          {!glass.accepted && (
            <Button size="sm" className="flex-1" onClick={() => onGlass({ ...glass, accepted: true })}>
              Accept
            </Button>
          )}
          <Button variant="raised" size="sm" className="flex-1" onClick={() => onGlass(null)}>
            Remove
          </Button>
        </div>
      )}
    </section>
  );
}

export type Option = { value: string; label: string; icon?: LucideIcon; detail?: string };

/** One of a few things picked from a menu, as wide as every control in the card: each with its name, and an icon and a detail when it has them. */
export function PickMenu({ label, value, options, disabled, onChange, className }: { label: string; value: string; options: readonly Option[]; disabled: boolean; onChange: (value: string) => void; className?: string }) {
  const chosen = options.find((option) => option.value === value);
  const Icon = chosen?.icon;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={disabled} aria-label={label} className={cn("field group flex h-7 w-44 shrink-0 items-center gap-1.5 px-2 text-left transition-shadow disabled:opacity-50", className)}>
        {Icon && <Icon aria-hidden size={13} className="shrink-0" />}
        <span className="min-w-0 flex-1 truncate">{chosen?.label ?? value}</span>
        <ChevronDown aria-hidden size={14} className={cn("shrink-0 text-muted-foreground transition-transform group-aria-expanded:rotate-180", GLIDE)} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={cn("max-h-72", options.some((option) => option.detail) ? "w-80" : "w-56")}>
        <DropdownMenuRadioGroup aria-label={label} value={value} onValueChange={(next) => onChange(next as string)} className="flex flex-col gap-0.5">
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value} closeOnClick className={itemClass}>
              {option.icon && <option.icon aria-hidden />}
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.detail && <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{option.detail}</span>}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The step this one follows, picked from a menu of the steps it may follow, each with its time in the cycle. */
function StepMenu({ motion, timing, words, steps, value, disabled, onChange }: { motion: MotionFile; timing: Timing; words: Words; steps: readonly MotionStep[]; value: string; disabled: boolean; onChange: (step: string) => void }) {
  const option = (step: MotionStep): Option => {
    const { start, end } = timing.times.get(step.id)!;
    return { value: step.id, label: words.what(step), icon: KIND_ICONS[kindOf(motion, step)], detail: `${round(start)} to ${round(end)} s` };
  };
  const chosen = motion.steps.find((step) => step.id === value);
  // The step it follows shows even when it may no longer be picked.
  return <PickMenu label="The step it follows" className={WHOLE} value={value} disabled={disabled} onChange={onChange} options={chosen && !steps.includes(chosen) ? [option(chosen), ...steps.map(option)] : steps.map(option)} />;
}
