"use client";

import { cn } from "cn";
import { createContext, type ReactNode, type RefObject, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Segmented } from "@/components/segmented";
import { EASING_FLUID, lessMotion } from "@/lib/glide";

// The two rows over a stage where Kinora works with you. The top says where the work is, what comes next and who builds. The foot is how you
// look at the machine: the cube, what you see and its cycle in one bar, and the view tools. Each row shares the room between the panels, so
// nothing in it can lie on something else, and what matters least gives way first.

/** What has given way, the first one first. Each holds what the ones before it did too. */
export const GIVES = { builder: 1, looks: 2, extras: 3, steps: 4, dot: 5 } as const;
const LAST = GIVES.dot;
/** Between two things of a row, and round it, in pixels. */
const GAP = 12;
/** The cube, a 28 px button with its gap and a bar's padding, as the foot lays them out. */
const [CUBE, TOOL, PAD] = [152, 32, 4];
/** What plays is this wide at most beside the words of the switch, and beside its icons, and by itself. */
const MOST = { words: 520, icons: 400, told: 480 };
/** Room that what plays likes to have, the least its button, its line and its seconds need, what its button and its seconds take without a line, and its button alone. */
const [LIKES, LEAST, PLAIN, BUTTON] = [230, 168, 100, 45];

type Slots = Record<"cube" | "cycle" | "tools", HTMLElement | null>;
type Rows = { level: number; slots: Slots; /** The bar at the foot holds the switch. */ switched: boolean };
const RowsContext = createContext<Rows>({ level: 0, slots: { cube: null, cycle: null, tools: null }, switched: false });
/** What has given way in the rows round this. */
export const useRows = () => useContext(RowsContext);

/** How the foot lays itself out in `free` pixels: how wide what stands beside the bar and the bar are, whether the cube and the tools stand over it, and whether all has room. */
export function footOf(free: number, level: number, { looks, tools }: { /** The switch, 0 with none. */ looks: number; tools: number }) {
  const shown = level >= GIVES.steps ? 1 : level >= GIVES.extras ? Math.min(2, tools) : tools;
  const right = shown * TOOL + PAD;
  const most = looks === 0 ? MOST.told : level >= GIVES.looks ? MOST.icons : MOST.words;
  const bar = looks + 2 * PAD;
  // The two sides are always as wide as each other, so the bar stands in the middle of the free part.
  const side = Math.max(CUBE, right);
  const room = free - 2 * (side + GAP);
  if (room >= bar + LIKES) return { tools: right, left: side, right: side, bar: Math.min(most, room), lifted: false, stacked: false, fits: true };
  // Else the cube stands over it, and then the tools too: it stays in the middle, and as long as it has room for a line.
  const beside = free - 2 * (right + GAP);
  const lifted = { tools: right, lifted: true };
  if (beside >= bar + LEAST) return { ...lifted, left: right, right, bar: Math.min(most, beside), stacked: false, fits: level >= GIVES.extras };
  // A line too short to pull is none: then only the button and the seconds stand there.
  const line = free >= bar + LEAST;
  return { ...lifted, left: 0, right: 0, bar: Math.min(line ? most : free >= bar + PLAIN ? bar + PLAIN : bar + BUTTON, free), stacked: true, fits: line && level >= GIVES.extras };
}

/**
 * How much has to give way, worked out from the room there is and how wide each thing is as it stands. It goes one step at a time, before
 * anything is painted, and remembers what each step needed, so a wider window gives it back. `about` names what the rows say: another text
 * starts anew.
 */
function useLevel(top: RefObject<HTMLElement | null>, { free, footFree, looks, tools, about }: { free: number; footFree: number; looks: RefObject<HTMLElement | null>; tools: number; about: string }) {
  const [held, setHeld] = useState<{ about: string; level: number; needs: number[]; looks: number[] }>({ about, level: 0, needs: [], looks: [] });
  const now = useMemo(() => (held.about === about ? held : { about, level: 0, needs: [], looks: [] }), [held, about]);
  const { level } = now;
  useLayoutEffect(() => {
    const row = top.current;
    if (!row || free <= 0) return;
    const measure = () => {
      const cells = ([...row.children] as HTMLElement[]).filter((cell) => cell.offsetWidth > 0);
      const need = cells.reduce((sum, cell) => sum + cell.offsetWidth, 0) + GAP * Math.max(0, cells.length - 1);
      const wide = looks.current?.offsetWidth ?? 0;
      const changed = (was: number | undefined, is: number) => was !== undefined && Math.abs(was - is) > 1;
      const anew = changed(now.needs[level], need) || changed(now.looks[level], wide);
      const [needs, wides] = anew ? [[], []] : [[...now.needs], [...now.looks]];
      needs[level] = need;
      wides[level] = wide;
      const fits = (at: number) => needs[at] !== undefined && needs[at] <= free && footOf(footFree, at, { looks: wides[at]!, tools }).fits;
      const next = anew && level > 0 ? 0 : !fits(level) && level < LAST ? level + 1 : level > 0 && fits(level - 1) ? level - 1 : level;
      if (next !== level || anew || now.needs[level] === undefined) setHeld({ about, level: next, needs, looks: wides });
    };
    measure();
    const watch = new ResizeObserver(measure);
    for (const cell of [...row.children, ...(looks.current ? [looks.current] : [])]) watch.observe(cell);
    return () => watch.disconnect();
  }, [about, footFree, free, level, looks, now, tools, top]);
  return { level, looks: now.looks[level] ?? 0 };
}

/** The cells of the rows (`data-cell`, by the edge they keep to) glide from where they stood as the room or what has given way changes (`key`), on the graphics chip alone. */
function useCellsGlide(rows: RefObject<HTMLElement | null>, key: string) {
  const was = useRef<{ key: string; at: (readonly [number, number])[] } | null>(null);
  useLayoutEffect(() => {
    const cells = [...rows.current!.querySelectorAll<HTMLElement>("[data-cell]")];
    const placeOf = (cell: HTMLElement) => {
      const row = cell.offsetParent as HTMLElement | null;
      return [(row?.offsetLeft ?? 0) + cell.offsetLeft + (cell.dataset.cell === "end" ? cell.offsetWidth : 0), (row?.offsetTop ?? 0) + cell.offsetTop + cell.offsetHeight] as const;
    };
    const note = () => (was.current = { key, at: cells.map(placeOf) });
    const before = was.current;
    const { at } = note();
    window.addEventListener("resize", note);
    if (before && before.key !== key && !("resizing" in document.documentElement.dataset) && !lessMotion())
      cells.forEach((cell, k) => {
        const by = [before.at[k]![0] - at[k]![0], before.at[k]![1] - at[k]![1]] as const;
        if (Math.hypot(...by) > 1) cell.animate([{ transform: `translate(${by[0]}px, ${by[1]}px)` }, { transform: "translate(0, 0)" }], { duration: 420, easing: EASING_FLUID, composite: "add" });
      });
    return () => window.removeEventListener("resize", note);
  }, [rows, key]);
}

/** The free part of the stage for each row, from its sides, and how far the foot stands from the stage's own foot. */
export type Sides = { width: number; top: { left: number; right: number }; foot: { left: number; right: number; bottom: number } };

/**
 * The rows, round what the stage draws. `looks` is the switch of the foot's bar, and `tools` how many view tools there are at most, so the
 * bar stands in one place with and without them. `about` names what the rows say. On a phone what comes next has a line of its own.
 */
export function StageRows({ sides, steps, actions, builder, looks, timeline, turns, fits, tools, about, phone, children }: { sides: Sides; steps: ReactNode; actions: ReactNode; builder: ReactNode; looks: ReactNode; /** What you look at has something to play. */ timeline: boolean; /** It has a cube and tools: a drawing has none. */ turns: boolean; /** The tools show without the cube too. */ fits: boolean; tools: number; about: string; phone: boolean; children: (foot: { lifted: boolean }) => ReactNode }) {
  const [cubeSlot, setCubeSlot] = useState<HTMLElement | null>(null);
  const [cycleSlot, setCycleSlot] = useState<HTMLElement | null>(null);
  const [toolsSlot, setToolsSlot] = useState<HTMLElement | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const switcher = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const footFree = sides.width - sides.foot.left - sides.foot.right - 2 * GAP;
  const { level, looks: wide } = useLevel(top, { free: sides.width - sides.top.left - sides.top.right - 2 * GAP, footFree, looks: switcher, tools, about });
  const switched = !!looks;
  const foot = footOf(footFree, level, { looks: switched ? wide : 0, tools });
  useCellsGlide(rows, JSON.stringify([sides.top, sides.foot, level, foot.lifted, foot.stacked]));
  return (
    <RowsContext value={{ level, slots: { cube: cubeSlot, cycle: cycleSlot, tools: toolsSlot }, switched }}>
      {children({ lifted: foot.lifted })}
      <div ref={rows} className="contents">
        <div className="pointer-events-none absolute top-3 z-10 grid gap-2" style={{ left: sides.top.left + GAP, right: sides.top.right + GAP }}>
          <div ref={top} className="flex h-9 items-center justify-between gap-3">
            <div data-cell="start" className="pointer-events-auto shrink-0 empty:hidden">
              {steps}
            </div>
            <div data-cell="end" className="pointer-events-auto ml-auto flex shrink-0 items-center gap-2">
              {!phone && actions}
              {builder}
            </div>
          </div>
          {phone && <div className="flex h-9 items-center justify-end gap-2 *:pointer-events-auto empty:hidden">{actions}</div>}
        </div>
        <div className="pointer-events-none absolute z-10" style={{ left: sides.foot.left + GAP, right: sides.foot.right + GAP, bottom: sides.foot.bottom + GAP }}>
          <div data-cell="start" className={cn("absolute left-0", !foot.lifted ? "bottom-0" : foot.stacked && footFree < CUBE + GAP + foot.tools ? "bottom-24" : "bottom-12")}>
            <div ref={setCubeSlot} inert={!turns} className={cn("pointer-events-auto", COMES, !turns && "opacity-0")} />
          </div>
          <div className="grid h-9 items-center" style={{ marginLeft: foot.left && foot.left + GAP, marginRight: foot.right && foot.right + GAP }}>
            <div data-cell="start" style={{ width: foot.bar }} className={cn("flex justify-self-center", !switched && "justify-center")}>
              {switched ? (
                <GrowBar width={foot.bar} shut={wide + 2 * PAD} open={timeline} switcher={switcher} looks={looks} slot={setCycleSlot} />
              ) : (
                // As wide as the row lets it be: what plays asks how wide it stands, so the bar can't take its width from it.
                <div className="menu pointer-events-auto flex h-9 w-full min-w-0 items-center p-1 not-has-[[data-cycle]]:hidden not-has-[[data-cycle=words]]:max-w-72">
                  <div ref={setCycleSlot} className="@container flex min-w-0 flex-1 empty:hidden" />
                </div>
              )}
            </div>
          </div>
          <div data-cell="end" className={cn("absolute right-0", foot.stacked ? "bottom-12" : "bottom-0")}>
            <div ref={setToolsSlot} inert={!turns && !fits} className={cn("pointer-events-auto", COMES, !turns && !fits && "opacity-0")} />
          </div>
        </div>
      </div>
    </RowsContext>
  );
}
/** What stands beside the bar comes and goes with what plays in it. */
const COMES = "transition-opacity duration-300 ease-(--ease-fluid) motion-reduce:transition-none";
/** How far what plays slides out of the switch as the bar gets wider, in pixels, and how long that takes, in ms: as `grow-glide` has it. */
const [OUT, GROWS] = [24, 600];

/**
 * The bar at the foot: the switch alone while `open` is off, `shut` pixels wide, and with what plays beside it `width` pixels. It stays in the middle as it grows to both
 * sides, and a click on the way turns it round from where it is. Nothing is laid out meanwhile: it is always as wide as at its widest, and only what is cut from it changes.
 */
function GrowBar({ width, shut, open, switcher, looks, slot }: { width: number; shut: number; open: boolean; switcher: RefObject<HTMLDivElement | null>; looks: ReactNode; slot: (element: HTMLElement | null) => void }) {
  // It glides only as it opens and shuts: with another window or panel it is as wide as it should be at once.
  const [was, setWas] = useState({ open, glides: false });
  if (was.open !== open) setWas({ open, glides: true });
  useEffect(() => {
    if (!was.glides) return;
    const timer = setTimeout(() => setWas({ open: was.open, glides: false }), GROWS + 100);
    return () => clearTimeout(timer);
  }, [was]);
  const glide = was.glides && "grow-glide";
  // How much of each side is not there now. Whole pixels, or its words would be soft.
  const less = open ? 0 : Math.max(0, Math.floor((width - shut) / 2));
  const by = (x: number) => ({ transform: `translateX(${x}px)` });
  const half = Math.round(width / 2);
  return (
    <div className="relative h-9 w-full">
      <div aria-hidden style={{ clipPath: `inset(0 ${less}px round 12px)` }} className={cn("menu grow-glass pointer-events-none absolute inset-0", glide)} />
      <div aria-hidden style={{ left: -48, width: half + 48 }} className="grow-half">
        <div style={{ left: 48, width, ...by(less) }} className={cn("menu grow-edge absolute top-12 h-9", glide)} />
      </div>
      <div aria-hidden style={{ left: half, width: width - half + 48 }} className="grow-half">
        <div style={{ left: -half, width, ...by(-less) }} className={cn("menu grow-edge absolute top-12 h-9", glide)} />
      </div>
      <div style={by(-less)} className={cn("pointer-events-none absolute inset-0 overflow-hidden", glide)}>
        <div style={by(2 * less)} className={cn("on-stage flex h-full items-center p-1", glide)}>
          <div ref={switcher} className="pointer-events-auto shrink-0">
            {looks}
          </div>
          <div data-timeline="" inert={!open} style={by(open ? 0 : -OUT)} className={cn("@container flex min-w-0 flex-1", glide, open ? "pointer-events-auto" : "opacity-0")}>
            <div ref={slot} className="flex min-w-0 flex-1 empty:hidden" />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Puts something into its place at the foot of the stage. */
export function InSlot({ name, children }: { name: keyof Slots; children: ReactNode }) {
  const slot = useRows().slots[name];
  return slot && createPortal(children, slot);
}

/** What you look at, in the bar at the foot. Without room for its words it shows its icons. */
export function LooksSwitch<V extends string>(props: Omit<Parameters<typeof Segmented<V>>[0], "inBar" | "icons">) {
  return <Segmented {...props} inBar icons={useRows().level >= GIVES.looks} />;
}
