"use client";

import type { LiveText } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Check, Mic, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { type ComponentProps, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Tool } from "@/components/model/stage-tools";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { drawn } from "@/lib/drawn";
import { EASE_FLUID } from "@/lib/glide";
import type { Voice } from "./use-voice";

/** One line of words in a box. */
const LINE = 20;

/** What you wrote with what you said after it. */
export const withHeard = (written: string, heard: string) => (written.trim() ? `${written.trimEnd()} ${heard}` : heard);

/**
 * The box's words while you speak: what you wrote, then what you said so far, split where the
 * grey part starts. `shown` is all of it, the same words `onHeard` writes in once you are done.
 */
function liveWords(text: string, { committed, tentative }: LiveText) {
  const before = text.trim() && (committed || tentative) ? `${text.trimEnd()} ` : text.trim() ? text.trimEnd() : "";
  const sure = committed && tentative ? `${committed} ` : committed;
  return { before, committed: sure, tentative, shown: before + sure + tentative };
}

/**
 * The box you write and speak in, the chat's own and the one of a message you edit: while you speak it shows `text` and the
 * words so far, and the part that may still change is grey. `text` is what you wrote. It is as high as its words, `lines` at least,
 * or always that high with `shut`.
 */
export function SpokenField({ ref, voice, text, lines, shut = false, placeholder, ...field }: { ref: RefObject<HTMLTextAreaElement | null>; voice: Voice; text: string; lines: number; shut?: boolean } & Omit<ComponentProps<"textarea">, "ref" | "value" | "className">) {
  const live = voice.live && liveWords(text, voice.live);
  useLayoutEffect(() => {
    const area = ref.current;
    if (!area) return;
    const least = lines * LINE;
    const room = area.parentElement!;
    // Its room stays as it is while it is measured, or the chat over the box would grow for that moment and lose its place at the end.
    room.style.height = `${room.offsetHeight}px`;
    area.style.height = "auto";
    area.style.height = `${shut ? least : Math.max(area.scrollHeight, least)}px`;
    room.style.height = "";
  }, [ref, text, lines, shut, live?.shown]);
  return (
    <div className="relative">
      <textarea
        ref={ref}
        rows={1}
        maxLength={2000}
        {...field}
        value={live ? live.shown : text}
        readOnly={!!live}
        placeholder={voice.writing || live ? "" : placeholder}
        className={cn("block w-full resize-none overflow-hidden bg-transparent text-(length:--fs-name) leading-5 outline-none placeholder:text-muted-foreground", live && "text-transparent caret-transparent")}
      />
      {live && (
        <div aria-hidden className="pointer-events-none absolute inset-0 text-(length:--fs-name) leading-5 break-words whitespace-pre-wrap">
          {live.before}
          {live.committed}
          <span className="text-muted-foreground">{live.tentative}</span>
        </div>
      )}
      {/* In place of the hint while the box is empty; under your words when you wrote some, where what you said will go. */}
      {voice.writing && <span className={cn("shimmer-text pointer-events-none text-(length:--fs-name) leading-5", (live?.shown ?? text) ? "block" : "absolute top-0 left-0")}>{t("chat.voice.writing")}</span>}
    </div>
  );
}

/** The microphone button under the words, while voice input is on, and its note that says to pick a speech model first. */
export function MicButton({ voice, disabled = false, className }: { voice: Voice; disabled?: boolean; className?: string }) {
  const button = useRef<HTMLButtonElement>(null);
  if (!voice.on) return null;
  return (
    <>
      <Tool label={t("chat.voice.speak")} shortcut="talk" render={<Button ref={button} type="button" variant="quiet" size="icon-sm" disabled={disabled || voice.writing} onPointerDown={voice.onPointerDown} onClick={voice.onClick} className={className} />}>
        <Mic size={16} />
      </Tool>
      <Popover open={voice.note} onOpenChange={(open) => !open && voice.closeNote()}>
        <PopoverContent anchor={button} side="top" align="end" sideOffset={8} className="w-auto px-3 py-2 text-[13px] leading-5 whitespace-nowrap">
          <p>
            {drawn("chat.voice.pickModel", {
              page: (
                <Link href="/settings/voice" className="font-medium underline underline-offset-4">
                  {t("chat.voice.page")}
                </Link>
              ),
            })}
          </p>
        </PopoverContent>
      </Popover>
    </>
  );
}

/** Why nothing of what you said was written down, if so, with a way to try the recording again. */
export function voiceProblem(voice: Voice) {
  if (!voice.tryAgain) return voice.error;
  return (
    <>
      {voice.error}{" "}
      <Button type="button" variant="link" className="inline h-auto p-0 text-foreground underline underline-offset-4" onClick={voice.tryAgain}>
        {t("common.tryAgain")}
      </Button>
    </>
  );
}

const BARS = 48;
/** A bar's height in quiet, as a part of the tallest, so the wave still shows as a line. */
const LOWEST = 0.12;

/**
 * The recording row, in place of the buttons under the words: throw away, a red dot and the time, the wave of
 * your voice, and the main button to use what you said. No fill of its own, so the box stays calm.
 * The wave moves left, a bar for each tenth of a second, as tall as you were loud, and the dot
 * swells with your voice. With less motion asked for, both stay still.
 */
export function VoiceStrip({ voice, className }: { voice: Voice; className: string }) {
  return voice.recording !== null && <Recording started={voice.recording} voice={voice} className={className} />;
}

function Recording({ started, voice: { level, cancel, done: use }, className }: { started: number; voice: Voice; className: string }) {
  const wave = useRef<HTMLSpanElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const [seconds, setSeconds] = useState(0);
  const still = useReducedMotion();
  useEffect(() => {
    done.current?.focus();
    const heights: number[] = Array.from({ length: BARS }, () => LOWEST);
    let smooth = 0;
    const timer = setInterval(() => {
      setSeconds(Math.floor((Date.now() - started) / 1000));
      if (still) return;
      // A little smoothing, so one loud click doesn't jump out, but each word still shows.
      smooth = smooth * 0.35 + level.current * 0.65;
      heights.shift();
      heights.push(LOWEST + (1 - LOWEST) * smooth);
      // Height through `scale` only: a class that sets it too would multiply with it and flatten the wave.
      wave.current?.childNodes.forEach((bar, at) => ((bar as HTMLElement).style.scale = `1 ${heights[at].toFixed(2)}`));
      if (dot.current) dot.current.style.scale = String(1 + smooth);
    }, 100);
    return () => clearInterval(timer);
  }, [started, still, level]);
  return (
    <motion.div
      role="group"
      aria-label={t("chat.voice.recording")}
      className={cn("absolute flex items-center gap-2", className)}
      initial={{ opacity: 0, x: 8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={still ? { duration: 0 } : { duration: 0.28, ease: EASE_FLUID }}
    >
      <Tip label={t("chat.voice.cancel")}>
        <Button type="button" variant="quiet" size="icon-sm" aria-label={t("chat.voice.cancel")} onClick={cancel}>
          <X size={16} />
        </Button>
      </Tip>
      <span ref={dot} aria-hidden className="size-1.5 shrink-0 rounded-full bg-bad transition-[scale] duration-100 ease-linear" />
      <span className="min-w-8 text-xs text-muted-foreground tabular-nums">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </span>
      <span ref={wave} aria-hidden className="flex h-5 min-w-0 flex-1 items-center gap-[3px] overflow-hidden">
        {Array.from({ length: BARS }, (_, at) => (
          <i key={at} style={{ scale: `1 ${LOWEST}` }} className="h-full max-w-[2px] min-w-0.5 flex-1 bg-foreground transition-[scale] duration-100 ease-linear" />
        ))}
      </span>
      <Tip label={t("chat.voice.use")}>
        <Button ref={done} type="button" size="icon-sm" aria-label={t("chat.voice.use")} onClick={use}>
          <Check />
        </Button>
      </Tip>
    </motion.div>
  );
}
