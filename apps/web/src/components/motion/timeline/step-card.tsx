"use client";

import { type ChosenStep, type MotionFile, type MotionStep, moveFrom, moveSpeeds, type PROFILES, shares, type Start, type StepSeeThrough, type Timing, waitingOn } from "@kinemate/schema";
import { cn } from "cn";
import { ArrowDown, ArrowRight, ArrowUp, Check, ChevronDown, Lock, Minus, RotateCcw, RotateCw, ScanEye, Sparkles, Trash2 } from "lucide-react";
import { motion as animated, useReducedMotion } from "motion/react";
import { ActionButton } from "@/components/action-button";
import { SparklesIcon } from "@/components/icons/sparkles";
import { XIcon } from "@/components/icons/x";
import { EVEN, Info, Row, Setting } from "@/components/look/parts";
import { CARD_TITLE_ROW } from "@/components/model/stage-card";
import { Tool } from "@/components/model/stage-tools";
import { Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger, itemClass } from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AGENT } from "@/lib/agent";
import { GLIDE } from "@/lib/glide";
import { KIND_ICONS } from "../proposal-view";
import { ApprovedMark } from "./approve-check";
import { NUDGE, waiting } from "./layout";
import { NumberField } from "./number-field";
import { ProfileGraph } from "./profile-graph";
import { round, type wordsFor } from "./words";

type Words = ReturnType<typeof wordsFor>;
type Profile = keyof typeof PROFILES | "own";
const PROFILE_CHOICES = [
  { value: "air", label: "Air" },
  { value: "smooth", label: "Smooth" },
  { value: "even", label: "Even" },
  { value: "own", label: "Own" },
] as const;

/** How a step starts: first, or after or with another step. */
type Rule = "first" | "after" | "with";
const RULES = [
  { value: "first", label: "First" },
  { value: "after", label: "After" },
  { value: "with", label: "With" },
] as const;
const ruleOf = (start: Start): Rule => ("first" in start ? "first" : "after" in start ? "after" : "with");
/** The small arrow beside what a step does: which way it goes. */
const WAYS = { out: ArrowUp, back: ArrowDown, turn: RotateCw, "turn-back": RotateCcw, run: ArrowRight, stay: Minus };
const followedBy = (start: Start) => ("first" in start ? undefined : "after" in start ? start.after : start.with);
/** The start rule for `rule`, following `other` and waiting `wait` seconds. */
function startFor(rule: Rule, other: string | undefined, wait: number): Start {
  return waiting(rule === "first" || !other ? { first: true } : rule === "after" ? { after: other } : { with: other }, wait);
}

/** How the card comes and goes: it slides a little and fades, as the panels glide. */
const CARD_GLIDE = { duration: 0.3, ease: [0.23, 1, 0.32, 1] as const };

/** Every control in the card is this wide and ends at the same edge. */
const CONTROL = "flex w-44 shrink-0 items-center gap-1";

/**
 * The chosen step's card, on the stage's right. First what it does and when in the cycle, then when
 * it runs: its start rule, the step it follows, its wait and its time. Then, for a move, how far it goes, its top speed (type it and
 * the time follows) and how it speeds up and slows down, as a graph with two corners to drag. Last,
 * Kinora's reason. No lines split the card: its parts stand apart by space, as on the Look card,
 * and only the foot has one. A time Kinora guessed is marked until you confirm or change it. Each edit is one
 * change, saved at once and undone with Undo. Read-only for a draft or in a window that doesn't
 * build: `onChange` is then undefined. The card slides in when a step is chosen and out when none
 * is (inside `AnimatePresence`); from one step to the next it stays and only its numbers change.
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
 */
export function StepCard({
  motion,
  timing,
  step,
  words,
  onChange,
  onApprove,
  onDelete,
  onAsk,
  onGlass,
  onClose,
  readOnlyWhy,
}: {
  motion: MotionFile;
  timing: Timing;
  step: MotionStep;
  words: Words;
  onChange?: (step: MotionStep) => void;
  onApprove?: (on: boolean) => void;
  onDelete?: () => void;
  onAsk?: (steps: ChosenStep[]) => void;
  /** Accepts the parts Kinora named to see through, or removes them (null). */
  onGlass?: (glass: StepSeeThrough | null) => void;
  onClose: () => void;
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
  const followed = followedBy(step.start);
  const wait = step.start.wait ?? 0;
  const name = words.nameOf(step.do === "move" ? step.group : step.belt);
  /** What the step does, in a few words, and which way: from where its group stood to where it goes. */
  const does = words.does(step, from);
  const Way = WAYS[does.way];
  const still = useReducedMotion();
  const away = { opacity: 0, x: still ? 0 : 16 };

  return (
    <animated.section
      aria-label={`Step: ${words.what(step)}`}
      initial={away}
      animate={{ opacity: 1, x: 0 }}
      exit={away}
      transition={still ? { duration: 0 } : CARD_GLIDE}
      className="menu pointer-events-auto flex max-h-full w-80 flex-col overflow-hidden p-0 text-[13px]"
    >
      <div className={CARD_TITLE_ROW}>
        <Icon aria-hidden size={15} className="shrink-0 text-muted-foreground" />
        <h2 title={name} className="min-w-0 truncate text-sm font-semibold">
          {name}
        </h2>
        <Info label="this step">Drag its bar to move it. Pull its right edge to set its time. Shift and the arrow keys nudge it.</Info>
        {onDelete && (
          <Tool label="Delete the step" keys={["Delete", "Delete"]} render={<Button variant="quiet" size="icon-sm" onClick={onDelete} className="ml-auto hover:text-bad" />}>
            <Trash2 />
          </Tool>
        )}
        <Button variant="quiet" size="icon-sm" aria-label="Close the step" onClick={onClose} className={cn(!onDelete && "ml-auto")}>
          <XIcon size={16} />
        </Button>
      </div>
      {/* A new step starts with fresh fields: what you were typing belonged to the step before. No line under the title, as on every card on the stage. */}
      <ScrollArea key={step.id} className="min-h-0 flex-1">
        {readOnlyWhy && (
          <p className="flex items-center gap-2 px-3 pb-2 text-xs text-muted-foreground">
            <Lock aria-hidden size={13} className="shrink-0" />
            {readOnlyWhy}
          </p>
        )}
        <div className="flex flex-col px-3 pb-1.5">
          {/* What the step does and when, on the rows' own grid: the words left, the time where the values stand. */}
          <p className="flex h-8 items-center justify-between gap-3 text-[13px]">
            <span className="flex min-w-0 items-center gap-1.5 font-medium">
              <Way aria-hidden size={14} className="shrink-0 text-muted-foreground" />
              <span className="truncate">{does.words}</span>
            </span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {round(start)} to {round(end)} s
            </span>
          </p>
          <Row label="Starts">
            <Segmented
              size="sm"
              label="Starts"
              value={rule}
              disabled={off || others.length === 0}
              onChange={(next) => edit({ start: startFor(next, followed ?? others[0]?.id, wait) })}
              className="flex w-44 shrink-0 *:flex-1 *:px-1"
              choices={RULES}
            />
          </Row>
          {followed !== undefined && (
            <Row label={rule === "after" ? "After" : "With"}>
              <StepMenu motion={motion} timing={timing} words={words} steps={others} value={followed} disabled={off} onChange={(other) => edit({ start: startFor(rule, other, wait) })} />
            </Row>
          )}
          <Row label="Wait">
            <span className={CONTROL}>
              <NumberField label="Wait" value={wait} unit="s" disabled={off} onCommit={(value) => edit({ start: waiting(step.start, value) })} />
            </span>
          </Row>
          <Row
            label={
              <>
                Time
                {step.guess && <Tag className="ml-1">guess</Tag>}
              </>
            }
          >
            <span className={CONTROL}>
              <NumberField label="Time" value={step.time} unit="s" least={NUDGE} disabled={off} onCommit={(time) => edit({ time })} />
              {step.guess && !off && (
                <Tool label={`Confirm ${AGENT}’s guess`} render={<Button variant="quiet" size="icon-sm" onClick={() => edit({ time: step.time })} />}>
                  <Check />
                </Tool>
              )}
            </span>
          </Row>
        </div>
        {step.do === "move" && (
          <div className="flex flex-col px-3 pt-2 pb-3">
            {travel && (
              <Row label={travel.kind === "turn" ? "Angle" : "Stroke"}>
                <span className={CONTROL}>
                  <NumberField label={travel.kind === "turn" ? "Angle" : "Stroke"} value={step.to} unit={unit} most={travel.travel} disabled={off} onCommit={(to) => edit({ to })} />
                </span>
              </Row>
            )}
            <Row label="Top speed" info="Type a speed and the time follows.">
              <span className={CONTROL}>
                <NumberField
                  label="Top speed"
                  value={speeds.top}
                  unit={`${unit}/s`}
                  least={0.01}
                  disabled={off || distance === 0}
                  onCommit={(top) => edit({ time: Number(Math.max(NUDGE, distance / top / (1 - shares(profile).speedUp / 2 - shares(profile).slowDown / 2)).toFixed(2)) })}
                />
              </span>
            </Row>
            <div className="pt-1.5">
              <Setting label="Profile" value={speeds.speedUp ? `speeds up at ${round(speeds.speedUp)} ${unit}/s²` : "one speed"} info="How the move speeds up and slows down. Drag a corner for your own.">
                <Segmented size="sm" label="Profile" value={named} onChange={(next) => next !== "own" && edit({ profile: next })} className={EVEN} choices={PROFILE_CHOICES} disabled={off} />
                <ProfileGraph profile={profile} time={step.time} distance={distance} unit={unit} disabled={off} onChange={(own) => edit({ profile: own })} />
              </Setting>
            </div>
          </div>
        )}
        {step.seeThrough && <SeeThroughList glass={step.seeThrough} onGlass={onGlass} />}
        {step.why && (
          <p className="flex gap-2 px-3 pt-1 pb-3 text-xs leading-5 text-muted-foreground">
            <Sparkles aria-hidden size={13} className="mt-[3.5px] shrink-0" />
            <span>
              <span className="font-medium text-foreground">{AGENT}:</span> {step.why}
            </span>
          </p>
        )}
      </ScrollArea>
      {(onAsk || onApprove) && (
        <div className="flex shrink-0 gap-1.5 border-t p-1.5">
          {onApprove && (
            <Button
              variant="raised"
              size="sm"
              aria-pressed={step.approved !== undefined}
              aria-label="Approve step"
              title={step.approved ? `Approved by ${step.approved.by}. Click to take it back.` : "Approve this step"}
              className="flex-1 gap-1.5 pl-1.5"
              onClick={() => onApprove(!step.approved)}
            >
              <ApprovedMark state={step.approved ? "all" : "none"} />
              {step.approved ? "Approved" : "Approve step"}
            </Button>
          )}
          {onAsk && (
            <ActionButton icon={SparklesIcon} variant="raised" size="sm" className="flex-1" onClick={() => onAsk([{ id: step.id, words: `${name}: ${does.words}` }])}>
              Chat with {AGENT}
            </ActionButton>
          )}
        </div>
      )}
    </animated.section>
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
    <section aria-label="See-through while it plays" className="flex flex-col gap-1.5 px-3 pt-1 pb-3">
      <p className="flex h-7 items-center gap-1.5 text-[13px] font-medium">
        <ScanEye aria-hidden size={14} className="shrink-0 text-muted-foreground" />
        See-through while it plays
        <Tag className="ml-auto">{glass.accepted ? "accepted" : "proposed"}</Tag>
      </p>
      <ul className="pane flex flex-col px-2.5 py-1.5 text-xs leading-5">
        {glass.parts.map((path) => (
          <li key={path} title={path} className="truncate">
            {partName(path)}
          </li>
        ))}
      </ul>
      <p className="flex gap-2 text-xs leading-5 text-muted-foreground">
        <Sparkles aria-hidden size={13} className="mt-[3.5px] shrink-0" />
        <span>
          <span className="font-medium text-foreground">{AGENT}:</span> {glass.why}
        </span>
      </p>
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

/** What a step moves, for its icon: a belt, a slide or a turn. */
const kindOf = (motion: MotionFile, step: MotionStep) => (step.do === "run" ? "belt" : (motion.groups.find((group) => group.id === step.group)?.kind ?? "slide"));

/** The step this one follows, picked from a menu of the steps it may follow, each with its time in the cycle. */
function StepMenu({ motion, timing, words, steps, value, disabled, onChange }: { motion: MotionFile; timing: Timing; words: Words; steps: readonly MotionStep[]; value: string; disabled: boolean; onChange: (step: string) => void }) {
  const chosen = motion.steps.find((step) => step.id === value);
  const Icon = KIND_ICONS[chosen ? kindOf(motion, chosen) : "slide"];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={disabled} aria-label="The step it follows" className="field group flex h-7 w-44 shrink-0 items-center gap-1.5 px-2 text-left transition-shadow disabled:opacity-50">
        <Icon aria-hidden size={14} className="shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{chosen ? words.what(chosen) : value}</span>
        <ChevronDown aria-hidden size={14} className={cn("shrink-0 text-muted-foreground transition-transform group-aria-expanded:rotate-180", GLIDE)} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-72 w-80">
        <DropdownMenuRadioGroup aria-label="The step it follows" value={value} onValueChange={(next) => onChange(next as string)} className="flex flex-col gap-0.5">
          {steps.map((step) => {
            const RowIcon = KIND_ICONS[kindOf(motion, step)];
            const { start, end } = timing.times.get(step.id)!;
            return (
              <DropdownMenuRadioItem key={step.id} value={step.id} closeOnClick className={itemClass}>
                <RowIcon aria-hidden className="text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{words.what(step)}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {round(start)} to {round(end)} s
                </span>
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
