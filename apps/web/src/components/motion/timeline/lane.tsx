"use client";

import type { Held, MotionStep, StepTime } from "@kinemate/schema";
import { factsText, t } from "@kinemate/words";
import { cn } from "cn";
import { Check, Plus } from "lucide-react";
import { type CSSProperties, Fragment, memo } from "react";
import { Tool } from "@/components/model/stage-tools";
import { Button } from "@/components/ui/button";
import { type Row, stepsNear } from "./layout";
import type { Hue, Round } from "./rows";
import { textWidth } from "./text-width";
import { PAD } from "./use-window";
import { round, type wordsFor } from "./words";

/** The scale of the drawing, and which part of it is near enough to draw, all in pixels from the chart's left. */
export type Scale = { perSecond: number; from: number; to: number; wide: number };
/** How tall a row, a heading and their bars are, and how big the words on them are, in pixels. */
export type Sizes = { row: number; head: number; letters: number };
export const SIZES = { small: { row: 24, head: 19, letters: 11 }, larger: { row: 28, head: 22, letters: 12 } } as const satisfies Record<string, Sizes>;
/** The room over and under a bar in its row. */
const INSET = 3;
/** The bars of a folded section, slim in the middle of its heading. */
export const FOLDED_BAR = 8;
export const barOf = ({ row }: Sizes) => ({ top: INSET, height: row - 2 * INSET });
export const foldedBar = ({ head }: Sizes) => ({ top: (head - FOLDED_BAR) / 2, height: FOLDED_BAR });

/** The room between a bar and the step that follows it at once, so two steps read as one line with a seam. */
const SEAM = 1;
/** A bar narrower than this is a plain mark with no words. */
const SLIM = 12;
/** The room round a bar's words, and between a bar and the words beside it. */
const ROUND_WORDS = 8;
const BESIDE = 5;
/** How far the dashed line of a wait keeps from the bars, and the least that is worth drawing. */
const WAIT = { off: 3, least: 7 };

/** Where a time stands, on a whole pixel, so edges and marks stay sharp on a plain monitor. */
export const placeOf = (seconds: number, perSecond: number) => Math.round(PAD + seconds * perSecond);
/** How wide a step from `start` to `end` is drawn, with the seam to the next. */
export const longOf = (start: number, end: number, perSecond: number) => Math.max(2, placeOf(end, perSecond) - placeOf(start, perSecond) - SEAM);

/** Words that stay in sight while what they stand on runs out of the view: the chart moves them inside their box (see `keepWords` in the chart). */
export const stays = (x: number, long: number, words: number, how: "middle" | "start") => ({ "data-stays": how, "data-x": x, "data-long": long, "data-words": words });

/** What a bar says: the longest of `labels` that fits in a bar `long` px wide, or else beside it in the `room` up to the next step. */
type Said = { inside?: string; beside?: string; width: number };
function saidOn(labels: readonly string[], letters: number, long: number, room: number): Said {
  const fits = (most: number) => labels.find((each) => textWidth(each, letters) <= most);
  const inside = long < SLIM ? undefined : fits(long - ROUND_WORDS);
  const beside = inside === undefined ? fits(room - 2 * ROUND_WORDS) : undefined;
  return { inside, beside, width: textWidth(inside ?? beside ?? "", letters) };
}

type BarsProps = {
  times: ReadonlyMap<string, StepTime>;
  scale: Scale;
  sizes: Sizes;
  words: ReturnType<typeof wordsFor>;
  /** What each step's bar may say, longest first. */
  labels: ReadonlyMap<string, readonly string[]>;
  /** The step you chose, when it is on this line. */
  selected?: string;
  /** The steps that decide the cycle time. */
  chain: ReadonlySet<string>;
  /** Kinora's waiting change: its steps are see-through. */
  ghosts?: ReadonlySet<string>;
  /** Whether you may drag the bars and pull their edges. */
  grabs: boolean;
};

/** The steps of one row that are near the view, with their places in the row. */
const nearSteps = (steps: readonly MotionStep[], { times, scale: { perSecond, from, to } }: Pick<BarsProps, "times" | "scale">) => stepsNear(steps, times, (from - PAD) / perSecond, (to - PAD) / perSecond);

/**
 * One step's bar, with the words that fit it, or beside it when it is too short for any. A folded section's bars
 * have none.
 */
function Bar({ step, sign, start, end, said: { inside, beside, width: wide } = { width: 0 }, folded, hue, scale, sizes, words, selected, chain, ghosts, grabs }: BarsProps & { step: MotionStep; sign: string; start: number; end: number; said?: Said; folded?: boolean; hue?: Hue }) {
  const left = placeOf(start, scale.perSecond);
  const long = longOf(start, end, scale.perSecond);
  const slim = long < SLIM;
  const ghost = ghosts?.has(step.id);
  const onChain = chain.has(step.id) || undefined;
  return (
    <Fragment>
      <button
        type="button"
        aria-label={factsText([words.what(step), t("when.seconds", { seconds: round(end - start) }), words.start(step), ...(step.approved ? [t("timeline.bar.approved")] : []), ...(ghost ? [t("timeline.bar.waiting")] : [])])}
        aria-pressed={selected === step.id}
        data-step={step.id}
        data-guide={slim || folded ? undefined : step.guess ? "estimate" : "step"}
        data-hue={hue}
        data-running={sign === "1" || undefined}
        data-done={sign === "2" || undefined}
        data-chain={onChain}
        data-ghost={ghost || undefined}
        data-slim={(!ghost && slim) || undefined}
        style={{ left, width: long, ...(folded ? foldedBar(sizes) : barOf(sizes)) }}
        className={cn(ghost ? "bar-ghost" : "bar", "absolute z-[1] flex items-center justify-center overflow-hidden", grabs && !folded && "cursor-grab touch-none active:cursor-grabbing")}
      >
        {sign === "1" && !slim && <span aria-hidden data-fill={`${start}|${end}`} className="bar-fill" />}
        {inside !== undefined && (
          <span {...stays(left, long, wide, "middle")} className="pointer-events-none relative shrink-0 text-(length:--fs-note) leading-none font-medium whitespace-nowrap">
            {inside}
          </span>
        )}
        {step.approved && inside !== undefined && long > wide + 42 && <Check aria-hidden size={10} strokeWidth={2.5} className="absolute right-[7px] opacity-60" />}
        {grabs && !folded && long >= SLIM + 2 && <span data-edge="" aria-hidden className={cn("absolute inset-y-0 right-0 z-[2] w-1.5", ghost || (inside !== undefined && long < wide + 16) ? "cursor-ew-resize" : "bar-grip")} />}
      </button>
      {beside !== undefined && (
        <span aria-hidden data-chain={onChain} className="bar-beside pointer-events-none absolute top-0 text-(length:--fs-note) font-medium whitespace-nowrap" style={{ left: left + long + BESIDE, lineHeight: `${sizes.row}px` }}>
          {beside}
        </span>
      )}
    </Fragment>
  );
}

type LineProps = BarsProps & {
  /** Where the line stands from the top of the chart, in pixels. */
  top: number;
  /** Whether it goes: its section just folded, or the rows no longer fit what you look for. */
  out?: boolean;
  /** Whether it is near the view up and down. A line far away is drawn empty. */
  near: boolean;
};

type LaneProps = LineProps & {
  row: Row;
  hue: Hue;
  signs: string;
  over: boolean;
  /** Who holds what this row carries through the cycle. */
  held?: readonly Held[];
  /** The runs of the belt this row's pulley turns with, and which of them runs now. */
  runs?: readonly MotionStep[];
  runSigns?: string;
  /** Seconds the ruler spans. */
  span: number;
  /** Whether you may add steps on it. */
  adds: boolean;
};

/**
 * One row's lane: its steps as bars, a dashed line where it waits for the next one, who holds a carried
 * thing, and a pulley's stretches while its belt runs. It draws again only when something on it
 * changes: a step that starts or ends elsewhere leaves it be.
 */
export const Lane = memo(function Lane({ row, hue, signs, top, out, near, over, held, runs, runSigns, span, adds, ...line }: LaneProps) {
  const { times, scale, sizes, words, selected } = line;
  const { perSecond, from, to, wide } = scale;
  const place = (seconds: number) => placeOf(seconds, perSecond);
  const busy = signs.includes("1");
  const carried = row.kind === "carried";
  const follows = near && runs && row.follows !== undefined ? t("timeline.row.follows", { belt: words.nameOf(row.follows) }) : "";
  /** Each step near the view with what its bar says, where that ends, and where the next step on the row starts. A carried thing's row has its holders beside the bars instead. */
  const steps = (near ? nearSteps(row.steps, line) : []).map((found) => {
    const after = row.steps[found.at + 1]?.id;
    const then = after === undefined ? undefined : times.get(after);
    const next = then ? place(then.start) : wide;
    const ends = place(found.end) - SEAM;
    const said = saidOn(line.labels.get(found.step.id) ?? [], sizes.letters, longOf(found.start, found.end, perSecond), carried ? 0 : next - ends);
    return { ...found, said, after: then && after, next, ends };
  });
  /** The step the row waits for now: the first still to come, while none runs. */
  const waitsFor = busy ? -1 : signs.indexOf("0");
  return (
    <div data-row={row.id} data-hue={hue} data-over={over || undefined} data-out={out || undefined} className="tl-line tl-over border-b" style={{ height: sizes.row, transform: `translateY(${top}px)` }}>
      {near && carried && held && <Holders held={held} times={times} span={span} scale={scale} sizes={sizes} words={words} />}
      {near &&
        runs?.map((step, at) => {
          const { start, end } = times.get(step.id)!;
          if (PAD + end * perSecond < from || PAD + start * perSecond > to) return null;
          const [left, long] = [place(start), longOf(start, end, perSecond)];
          const width = textWidth(follows, sizes.letters);
          return (
            <span key={step.id} aria-hidden data-running={runSigns?.[at] === "1" || undefined} className="bar-follows pointer-events-none absolute flex items-center justify-center overflow-hidden" style={{ left, width: long, top: 5, height: sizes.row - 10 }}>
              {width + ROUND_WORDS <= long && (
                <span {...stays(left, long, width, "middle")} className="text-(length:--fs-note) leading-none font-medium whitespace-nowrap">
                  {follows}
                </span>
              )}
            </span>
          );
        })}
      {!carried &&
        steps.map(({ at, said, after, next, ends }) => {
          // The wait up to the next step. It begins after the words beside the bar, when it has some there.
          const left = ends + (said.beside === undefined ? WAIT.off : BESIDE + said.width + BESIDE);
          const width = next - WAIT.off - left;
          if (after === undefined || width < WAIT.least) return null;
          return <span key={`wait:${after}`} aria-hidden data-now={at + 1 === waitsFor || undefined} className="bar-wait" style={{ left, width, top: (sizes.row - 1.5) / 2, "--long": `${width}px`, "--takes": `${Math.max(1.1, Math.min(3, width / 150)).toFixed(2)}s` } as CSSProperties} />;
        })}
      {steps.map(({ step, at, start, end, said }) => (
        <Bar key={step.id} {...line} selected={selected === step.id ? selected : undefined} step={step} sign={signs[at]!} start={start} end={end} said={said} />
      ))}
      {/* Under the bars (they sit one layer up), so a bar that meets the playhead stays the one you grab. The chart keeps it at the playhead. */}
      {near && adds && !busy && (
        <Tool label={t("timeline.row.addStep", { name: row.name })} render={<Button variant="quiet" size="icon-sm" data-add="" className={cn("absolute left-0 h-auto w-6 transition-opacity focus-visible:opacity-100", over ? "opacity-100" : "opacity-0")} style={{ top: 1, height: sizes.row - 3 }} />}>
          <Plus size={14} />
        </Tool>
      )}
    </div>
  );
});

/** Who holds a carried thing, written along its row from where each one takes it: after the bar of the step that passed it on. */
function Holders({ held, times, span, scale, sizes, words }: { held: readonly Held[]; times: ReadonlyMap<string, StepTime>; span: number; scale: Scale; sizes: Sizes; words: BarsProps["words"] }) {
  const { perSecond, from, to } = scale;
  return held.map((stretch, at, all) => {
    const by = stretch.why === undefined ? undefined : times.get(stretch.why);
    const start = by ? by.end : stretch.from;
    const left = PAD + start * perSecond;
    const long = ((all[at + 1]?.from ?? span) - start) * perSecond;
    if (long <= 24 || left + long < from || left > to) return null;
    const said = words.holderOf(stretch.on);
    return (
      <span key={`${stretch.from}:${stretch.on}`} data-held={stretch.on} className={cn("pointer-events-none absolute inset-y-0 overflow-hidden pl-1.5 text-(length:--fs-note) text-ellipsis whitespace-nowrap text-muted-foreground", !by && at > 0 && "border-l")} style={{ left, width: long, lineHeight: `${sizes.row - 1}px` }}>
        <span {...stays(left, long - 12, textWidth(said, sizes.letters), "start")} className="inline-block">
          {said}
        </span>
      </span>
    );
  });
}

/** A section's heading on the lanes' side: the rounds it goes through, or all its steps as slim bars while it is folded. */
export const HeadLane = memo(function HeadLane({ rows, signs, hues, folded, rounds, roundNow, roundDone, top, out, near, ...line }: LineProps & { rows: readonly Row[]; /** The signs of each of its rows, split by "|", while it is folded. */ signs: string; hues: ReadonlyMap<string, Hue>; folded: boolean; rounds: readonly Round[]; roundNow: number; roundDone: number }) {
  const { scale, sizes } = line;
  const { perSecond } = scale;
  const each = signs.split("|");
  return (
    <div data-out={out || undefined} className="tl-line tl-band border-b" style={{ height: sizes.head, transform: `translateY(${top}px)` }}>
      {near && !folded && rounds.map(({ n, name, start, end, steps }, at) => {
        const left = placeOf(start, perSecond);
        const long = placeOf(rounds[at + 1]?.start ?? end, perSecond) - left - 2;
        if (left + long < scale.from || left > scale.to || long < 6) return null;
        const now = at === roundNow;
        const full = `${t("timeline.row.round", { n })}${name ? ` · ${name}` : ""}`;
        const count = `${roundDone}/${steps.length}`;
        const need = (said: string) => textWidth(said, sizes.letters) + 8 + (now ? textWidth(count, sizes.letters) + 18 : 0);
        const said = [full, String(n)].find((words) => need(words) <= long);
        return (
          <span key={n} aria-hidden data-now={now || undefined} className="tl-round pointer-events-none absolute inset-y-0 overflow-hidden pl-1.5 text-(length:--fs-note) font-medium whitespace-nowrap tabular-nums" style={{ left, width: long }}>
            {said !== undefined && (
              <span {...stays(left, long, need(said), "start")} className="flex h-full w-max items-center gap-1.5">
                {said}
                {now && (
                  <span key={count} className="tl-count px-[5px] leading-[15px]">
                    {count}
                  </span>
                )}
              </span>
            )}
          </span>
        );
      })}
      {near && folded && rows.flatMap((row, at) => nearSteps(row.steps, line).map(({ step, at: nth, start, end }) => <Bar key={step.id} {...line} selected={line.selected === step.id ? step.id : undefined} hue={hues.get(row.id)} step={step} sign={each[at]![nth]!} start={start} end={end} folded />))}
    </div>
  );
});
