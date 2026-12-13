"use client";

import { type MotionFile, type MotionStep, moveFrom, moveSpeeds, PROFILES, shares, type Start, type Timing, waitingOn } from "@kinemate/schema";
import { type ReactNode, useState } from "react";
import { Info } from "@/components/look/parts";
import { CARD_TITLE_ROW } from "@/components/model/stage-card";
import { XIcon } from "@/components/icons/x";
import { Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AGENT } from "@/lib/agent";
import { KIND_ICONS } from "../proposal-view";
import { NumberField } from "./number-field";
import { ProfileGraph } from "./profile-graph";
import { NUDGE, waiting } from "./layout";
import { round, type wordsFor } from "./words";

type Profile = keyof typeof PROFILES | "own";
const PROFILE_CHOICES = [
  { value: "air", label: "Air" },
  { value: "smooth", label: "Smooth" },
  { value: "even", label: "Even" },
  { value: "own", label: "Own" },
] as const;

/** The start rules a step may have: first, or after or with any step that doesn't wait for it. */
function startChoices(motion: MotionFile, step: MotionStep, words: ReturnType<typeof wordsFor>) {
  const blocked = waitingOn(motion.steps, step.id);
  const others = motion.steps.filter((other) => !blocked.has(other.id));
  return [{ key: "first", label: "First", start: { first: true } as Start }, ...others.flatMap((other) => [{ key: `after:${other.id}`, label: `After ${words.what(other)}`, start: { after: other.id } as Start }, { key: `with:${other.id}`, label: `With ${words.what(other)}`, start: { with: other.id } as Start }])];
}
const keyOf = (start: Start) => ("first" in start ? "first" : "after" in start ? `after:${start.after}` : `with:${start.with}`);

/**
 * The chosen step's numbers, on the stage's right: when it starts and how long it waits, how far a
 * group moves, its time or its top speed (type either, and the other follows), and how it speeds up
 * and slows down, as a graph with two corners to drag. Kinora's reason, and its guess until you
 * confirm it. Each edit is one change, saved at once and undone with Undo. Read-only for a draft or
 * in a window that doesn't build: `onChange` is then undefined.
 */
export function StepCard({ motion, timing, step, words, onChange, onClose, readOnlyWhy }: { motion: MotionFile; timing: Timing; step: MotionStep; words: ReturnType<typeof wordsFor>; onChange?: (step: MotionStep) => void; onClose: () => void; readOnlyWhy?: string }) {
  const [setBy, setSetBy] = useState<"time" | "speed">("time");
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
  const distance = step.do === "move" ? Math.abs(step.to - moveFrom(motion, timing.times, step.id)) : 0;
  const profile = step.do === "move" ? step.profile : "even";
  const speeds = moveSpeeds(distance, step.time, profile);
  const Icon = KIND_ICONS[step.do === "run" ? "belt" : (travel?.kind ?? "slide")];
  const named: Profile = typeof profile === "string" ? profile : "own";
  const choices = startChoices(motion, step, words);
  const wait = "first" in step.start ? 0 : (step.start.wait ?? 0);

  return (
    <section aria-label={`Step: ${words.what(step)}`} className="menu pointer-events-auto flex max-h-full w-80 flex-col overflow-hidden p-0">
      <div className={CARD_TITLE_ROW}>
        <Icon aria-hidden size={15} className="shrink-0 text-muted-foreground" />
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{words.what(step)}</h2>
        <Info label="This step">Drag its bar to move it, pull its right edge to change its time, or type here. Shift and the arrow keys nudge it by {NUDGE} s. Each change can be undone.</Info>
        <Button variant="quiet" size="icon-sm" aria-label="Close the step" onClick={onClose} className="-mr-1.5">
          <XIcon size={16} />
        </Button>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col pb-1.5 text-[13px]">
          {readOnlyWhy && <p className="px-3 pb-2 text-muted-foreground">{readOnlyWhy}</p>}
          <Row label="Starts">
            <select aria-label="Starts" disabled={off} value={keyOf(step.start)} onChange={(event) => edit({ start: choices.find((choice) => choice.key === event.target.value)!.start })} className="field h-7 w-full min-w-0 truncate px-2 disabled:opacity-60">
              {choices.map((choice) => (
                <option key={choice.key} value={choice.key}>
                  {choice.label}
                </option>
              ))}
            </select>
          </Row>
          {!("first" in step.start) && (
            <Row label="Wait">
              <NumberField label="Wait" value={wait} unit="s" disabled={off} onCommit={(value) => edit({ start: waiting(step.start, value) })} />
            </Row>
          )}
          {step.do === "move" && travel && (
            <Row label={travel.kind === "turn" ? "Angle" : "Stroke"}>
              <NumberField label={travel.kind === "turn" ? "Angle" : "Stroke"} value={step.to} unit={unit} most={travel.travel} disabled={off} onCommit={(to) => edit({ to })} />
            </Row>
          )}
          {step.do === "move" && (
            <Row label="Set by">
              <Segmented
                size="sm"
                label="Set by"
                value={setBy}
                onChange={setSetBy}
                className="w-full"
                choices={[
                  { value: "time", label: "Time" },
                  { value: "speed", label: "Speed" },
                ]}
              />
            </Row>
          )}
          {setBy === "time" || step.do === "run" ? (
            <Row label="Time">
              <NumberField label="Time" value={step.time} unit="s" least={NUDGE} disabled={off} onCommit={(time) => edit({ time })} />
              <Guess step={step} off={off} onConfirm={() => edit({ time: step.time })} />
            </Row>
          ) : (
            <Row label="Top speed">
              <NumberField label="Top speed" value={speeds.top} unit={`${unit}/s`} least={0.01} disabled={off || distance === 0} onCommit={(top) => edit({ time: Number(Math.max(NUDGE, distance / top / (1 - shares(profile).speedUp / 2 - shares(profile).slowDown / 2)).toFixed(2)) })} />
              <Guess step={step} off={off} onConfirm={() => edit({ time: step.time })} />
            </Row>
          )}
          {step.do === "move" && (
            <>
              <Row label={setBy === "time" ? "Top speed" : "Time"}>
                <span className="tabular-nums">{setBy === "time" ? `${round(speeds.top)} ${unit}/s` : `${round(step.time)} s`}</span>
              </Row>
              <div className="border-t px-3 pt-2 pb-1">
                <span className="text-muted-foreground">Profile</span>
                <Segmented size="sm" label="Profile" value={named} onChange={(next) => next !== "own" && edit({ profile: next })} className="mt-1.5 mb-2 w-full" choices={PROFILE_CHOICES} disabled={off} />
                <div className="flex justify-between text-[12px] text-muted-foreground">
                  <span>Speed over the move</span>
                  <span className="tabular-nums">{speeds.speedUp ? `speeds up at ${round(speeds.speedUp)} ${unit}/s²` : "one speed"}</span>
                </div>
                <ProfileGraph key={JSON.stringify(profile)} profile={profile} disabled={off} onChange={(own) => edit({ profile: own })} />
              </div>
            </>
          )}
          {step.why && (
            <p className="border-t px-3 pt-2 text-muted-foreground">
              {AGENT}: {step.why}
            </p>
          )}
        </div>
      </ScrollArea>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex h-9 items-center gap-2 border-t px-3 first:border-t-0">
      <span className="w-20 shrink-0 text-muted-foreground">{label}</span>
      <div className="flex min-w-0 flex-1 items-center gap-1.5">{children}</div>
    </div>
  );
}

/** Kinora's guessed time, marked until you change it or say it is right. */
function Guess({ step, off, onConfirm }: { step: MotionStep; off: boolean; onConfirm: () => void }) {
  if (!step.guess) return null;
  return (
    <>
      <Tag>guess</Tag>
      {!off && (
        <Button variant="link" size="sm" onClick={onConfirm} className="-mr-2.5 ml-auto">
          Confirm
        </Button>
      )}
    </>
  );
}
