"use client";

import type { ChangedShot, TourLook, TourShot, TourTransition } from "@kinemate/schema";
import { cn } from "cn";
import { Blend, ChevronDown, ChevronsRight, Ellipsis, type LucideIcon, Plus, Scissors, Spline } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, useState } from "react";
import { toast } from "sonner";
import { AppDialog } from "@/components/app-dialog";
import { DeleteForm } from "@/components/delete-form";
import { type MenuAnchor, type MenuEntry, PartMenu } from "@/components/model/part-menu";
import { Tool } from "@/components/model/stage-tools";
import { Segmented } from "@/components/segmented";
import { type CameraMove, MoveGrid, moveOf, MOVES, WAYS_IN, wayInOf } from "@/components/tour/camera-moves";
import { seeThroughOf } from "@/components/tour/shot-card";
import { usePicture } from "@/components/tour/shot-picture";
import { TOUR_LOOKS } from "@/components/tour/showcase";
import { snapsOf, snapTo } from "@/lib/tour-edits";
import { type CameraLine, useSeen } from "@/components/tour/use-camera-line";
import type { Showcase } from "@/components/tour/use-showcase";
import { Button } from "@/components/ui/button";
import { itemClass, separatorClass } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Keys } from "@/components/keys";
import { useDrag } from "@/hooks/use-drag";
import { useKept } from "@/hooks/use-kept";
import { useLongPress } from "@/hooks/use-long-press";
import { AGENT } from "@/lib/agent";
import { GLIDE } from "@/lib/glide";
import { countOf } from "@/lib/run-text";
import { laneOf, roomFor, type ShotBar, type WayIn } from "./camera-layout";
import { NUDGE } from "./layout";
import { AT_PLAYHEAD, COLUMNS, PAD, PLAYHEAD_X, type Scale, SEAM, SLIDES, SNAP } from "./scale";

/** How tall the row is, with its shots' pictures, and folded. */
const TALL = 48;
const FOLDED = 28;
/** How wide a picture stands beside a shot's words, in pixels: a wide one, 40 px high. */
const PICTURE = 71;
/** How wide a shot of Kinora's that waits is, at least, to show its move beside its number, in pixels. */
const GHOST_ICON = 36;
/** How many loops of the tour show side by side to pick one of. */
const MOST_CYCLES = 3;

const WAY_ICONS: Record<TourTransition, LucideIcon> = { glide: Spline, cut: Scissors, fade: Blend };

type Input = {
  camera: CameraLine;
  showcase: Showcase;
  canEdit: boolean;
  /** The part chosen on the stage. */
  selected: { path: string; name: string } | null;
  /** Chooses a shot, in place of a step. */
  onOpen: (id: string) => void;
  /** Plays the film from where the playhead is. */
  onPlay: () => void;
  /** Pauses whatever plays. */
  onPause: () => void;
  /** Asks Kinora for a tour, in the chat. */
  onAsk?: () => void;
};

/** Where a new shot would go in the cycle that shows, a picture of the view it starts from, and whether the shot there can be split instead. */
type Adding = { from: number; to: number; splits: boolean; picture?: string };

/** What of the row a menu is about: a shot, how the film goes into one, or the row itself. */
type Menu = { of: "shot"; id: string; at: MenuAnchor; /** Whether the playhead stands where this shot can be split. */ splits: boolean } | { of: "way"; id: string; at: MenuAnchor } | { of: "row"; at: MenuAnchor };

/**
 * The camera's row, under the ruler: the tour's shots as pictures, over the time each one shows.
 * Drag one to move it, pull either end to stretch it. Between two shots a line is a glide, a dark block a
 * fade, and a seam a cut; zoomed in, a small button on each opens how the film goes in. A quiet hatch is a part that no shot
 * shows, which the film skips. A shot that a later one covers shows as a slim, faint bar. **+** adds
 * a shot from the view you see now, at the playhead.
 *
 * It gives the timeline what it draws there: the row at the ruler's scale, what the foot says, and the
 * chosen shot's step, which a line ties it to.
 */
export function useCameraRow({ camera, showcase, canEdit, selected, onOpen, onPlay, onPause, onAsk }: Input): { row: (scale: Scale) => ReactNode; foot?: ReactNode; tie: { from: number; step: string } | null; add: () => void } {
  /** Where the shot you are about to add goes, with a picture of the view it starts from. */
  const [adding, setAdding] = useState<Adding | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [asking, setAsking] = useState(false);
  const [foldKept, keepFold] = useKept("km-camera-row");
  const { timing } = showcase;
  const { chosenShot } = camera;
  /** Whether you change the shots now: a change of Kinora's that waits is answered first. */
  const edits = canEdit && !camera.waiting;
  // What asks for an edit goes as the change comes in, and doesn't come back after it.
  if (!edits && (adding || asking)) {
    setAdding(null);
    setAsking(false);
  }
  const chosen = chosenShot && camera.spanOf(chosenShot);

  const add = () => {
    onPause();
    const room = camera.askRoom();
    if (!room) return;
    keepFold("open");
    const loop = Math.floor((room.from + 1e-6) / timing.cycle) * timing.cycle;
    setAdding({ from: room.from - loop, to: room.to - loop, splits: camera.splits() !== null, picture: camera.drawView() });
  };
  const pick = (move: CameraMove) => {
    setAdding(null);
    camera.add(move);
  };

  const shotOf = (id: string) => camera.shots.find((shot) => shot.id === id);
  const waysMenu = (shot: TourShot): MenuEntry[] => WAYS_IN.map(({ value, label, time }) => ({ id: value, label, detail: time, on: (shot.transition ?? "glide") === value }));
  const intoBy = (id: string) => (way: string) => camera.change(id, { transition: way as TourTransition });
  const shotMenu = (shot: TourShot, splits: boolean): MenuEntry[] => {
    const glass = seeThroughOf(shot, selected);
    const play = {
      label: "Play from here",
      onClick: () => {
        onOpen(shot.id);
        onPlay();
      },
    };
    if (!edits) return [play];
    return [
      play,
      { label: "Split at the playhead", shortcut: "splitShot", disabled: !splits, onClick: camera.split },
      { label: "Duplicate", disabled: !camera.canCopy(shot.id), onClick: () => camera.copy(shot.id) },
      "line",
      { label: "Way in", detail: wayInOf(shot.transition).label, sub: waysMenu(shot), onSub: intoBy(shot.id) },
      { label: "See through", detail: glass.choices.find(({ value }) => value === glass.value)?.label, sub: glass.choices.map(({ value, label }) => ({ id: value, label, on: value === glass.value })), onSub: (next) => camera.change(shot.id, glass.pick(next)) },
      "line",
      { label: "Delete", shortcut: "deleteStep", disabled: camera.shots.length < 2, onClick: () => camera.remove(shot.id) },
    ];
  };
  const rowMenu: MenuEntry[] = [
    { label: "Play tour", shortcut: "tour", onClick: () => showcase.play() },
    "line",
    { label: "Words", detail: TOUR_LOOKS.find(({ value }) => value === showcase.look)?.label, sub: TOUR_LOOKS.map(({ value, label }) => ({ id: value, label, on: value === showcase.look })), onSub: (look) => showcase.changeLook(look as TourLook) },
    { label: "Add a cycle", disabled: !edits, onClick: camera.addCycle },
    ...(onAsk ? [{ label: `Ask ${AGENT} for a tour`, onClick: onAsk }] : []),
    ...(showcase.made ? [] : (["line", { label: "Make it again from the motion", disabled: !edits, onClick: () => setAsking(true) }] as const)),
  ];
  const about = menu && menu.of !== "row" ? shotOf(menu.id) : undefined;
  const span = about && camera.spanOf(about);

  const row = (scale: Scale) => (
    <CameraRow scale={scale} camera={camera} showcase={showcase} canEdit={canEdit} edits={edits} folded={foldKept === "shut"} onFold={(shut) => keepFold(shut ? "shut" : "open")} adding={adding} onAdd={add} onOpen={onOpen} menu={menu} onMenu={setMenu}>
      <Popover open={adding !== null} onOpenChange={(open) => !open && setAdding(null)}>
        <PopoverContent anchor={() => document.querySelector("[data-new-shot]")} side="top" sideOffset={16} collisionPadding={12} aria-label="New shot" className="w-76">
          <p className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground tabular-nums">New shot from this view, at {adding?.from.toFixed(1)} s</p>
          <div className="px-1">
            <MoveGrid value={null} onPick={pick} />
          </div>
          <div aria-hidden className={separatorClass} />
          <button
            type="button"
            disabled={!adding?.splits}
            onClick={() => {
              setAdding(null);
              camera.split();
            }}
            className={cn(itemClass, "item flex w-full items-center disabled:opacity-50")}
          >
            Split the shot here
            <Keys id="splitShot" className="ml-auto" />
          </button>
        </PopoverContent>
      </Popover>
      <PartMenu
        anchor={menu?.at ?? null}
        title={about && span ? (menu?.of === "way" ? "Way in" : `${about.title} · ${span.from.toFixed(1)} to ${span.to.toFixed(1)} s`) : undefined}
        entries={menu?.of === "row" ? rowMenu : about ? (menu?.of === "way" ? waysMenu(about).map((entry) => (entry === "line" ? entry : { ...entry, onClick: () => intoBy(about.id)(entry.id!) })) : shotMenu(about, menu?.of === "shot" && menu.splits)) : []}
        onClose={() => setMenu(null)}
      />
      <AppDialog open={asking} onOpenChange={setAsking}>
        {(close) => (
          <DeleteForm
            title="Make the tour from the motion again?"
            description="One shot of each thing that moves, in cycle order."
            submitLabel="Make again"
            onDelete={async () => {
              showcase.changeShots(null);
              return () => {
                close();
                toast.success("Tour made from the motion again");
              };
            }}
          >
            Your shots go. Undo brings them back.
          </DeleteForm>
        )}
      </AppDialog>
    </CameraRow>
  );

  const foot = adding ? (
    `The new shot runs from ${adding.from.toFixed(1)} to ${adding.to.toFixed(1)} s.`
  ) : chosenShot && chosen ? (
    <>
      <span className="font-medium text-foreground">{chosenShot.title}</span>
      {" · "}
      {MOVES[moveOf(chosenShot)].label}
      {camera.walk && <span className="tabular-nums"> {camera.walk.way.length.toFixed(1)} m</span>}
      {" · "}
      <span className="tabular-nums">
        {chosen.from.toFixed(2)} s → {chosen.to.toFixed(2)} s ({(chosen.to - chosen.from).toFixed(2)} s)
      </span>
    </>
  ) : showcase.made && camera.shots.length > 0 ? (
    `Kinemate made these shots from the motion.${edits ? " Change one and they are yours." : ""}`
  ) : undefined;
  return { row, foot, tie: chosenShot?.step && chosen && chosen.cycle === camera.cycle && !chosen.covered ? { from: chosen.from, step: chosenShot.step } : null, add };
}

type RowProps = {
  scale: Scale;
  camera: CameraLine;
  showcase: Showcase;
  /** Whether this window builds, and whether you change the shots in it now. */
  canEdit: boolean;
  edits: boolean;
  folded: boolean;
  onFold: (shut: boolean) => void;
  adding: Adding | null;
  onAdd: () => void;
  onOpen: (id: string) => void;
  menu: Menu | null;
  onMenu: (menu: Menu) => void;
  children: ReactNode;
};

/** A shot you hold: where it stood on the line, which end you pull, and where it is now, with what is kept once you let go. */
type Held = { id: string; from: number; to: number; edge: "start" | "end" | null; perSecond: number; last?: { from: number; to?: number } };

function CameraRow({ scale, camera, showcase, canEdit, edits, folded, onFold, adding, onAdd, onOpen, menu, onMenu, children }: RowProps) {
  const { px, perSecond, wide, zoomed } = scale;
  const { timing } = showcase;
  const { cycle, cycles } = camera;
  const zero = (cycle - 1) * timing.cycle;
  const lane = laneOf(camera.shots, timing, cycle);
  /** Where the shots Kinora takes away, moves, or makes longer or shorter stand now. */
  const before = camera.ghosts && camera.waiting ? movedBars(laneOf(showcase.shots, timing, cycle).bars, lane.bars, camera.waiting) : [];
  /** Where the shot you drag stood, as a dashed outline. */
  const [was, setWas] = useState<{ from: number; to: number } | null>(null);

  const grab = useDrag<Held>(
    (held, dx) => {
      if (!held.perSecond) return;
      const [near, by] = [SNAP / held.perSecond, dx / held.perSecond];
      const { starts, ends, first: earliest } = snapsOf(showcase.settled(), held.id, timing, [camera.clock.line()]);
      const [first, last] = [Math.min(zero, held.from), Math.max(zero + timing.cycle, held.to)];
      if (held.edge === "end") {
        const to = held.to + by;
        held.last = { from: held.from, to: Math.min(last, Math.max(held.from + 1, snapTo(to, ends, near) ?? to)) };
      } else if (held.edge === "start") {
        const from = held.from + by;
        held.last = { from: Math.max(first, earliest, Math.min(held.to - 1, snapTo(from, starts, near) ?? from)), to: held.to };
      } else {
        const [from, long] = [held.from + by, held.to - held.from];
        const end = snapTo(from + long, ends, near);
        held.last = { from: Math.max(first, Math.min(last - 1, snapTo(from, starts, near) ?? (end === null ? from : end - long))) };
      }
      if (!was) setWas({ from: held.from - zero, to: held.to - zero });
      camera.place(held.id, held.last, false);
    },
    (held) => {
      setWas(null);
      if (held.last) camera.place(held.id, kept(held, snapsOf(showcase.settled(), held.id, timing, [camera.clock.line()])), true);
    },
    {
      sideways: true,
      cutShort() {
        setWas(null);
        camera.letGo();
      },
    },
  );

  const tall = folded ? FOLDED : TALL;
  const chips = zoomed && edits && !folded ? lane.ways.filter(({ from, to }, at, all) => at === 0 || px((from + to) / 2) - px((all[at - 1]!.from + all[at - 1]!.to) / 2) > 26) : [];
  return (
    <div className="tl-band grid shrink-0" style={{ ...COLUMNS, height: tall }}>
      <div className="flex min-w-0 items-center gap-1 border-r border-b pr-1.5 pl-2">
        <button type="button" aria-expanded={!folded} aria-label={folded ? "Unfold the camera's row" : "Fold the camera's row"} onClick={() => onFold(!folded)} className="item -my-0.5 flex min-w-0 flex-1 items-center gap-[5px] self-stretch text-left">
          <ChevronDown aria-hidden size={12} strokeWidth={1.8} className={cn("shrink-0 text-muted-foreground transition-transform", GLIDE, folded && "-rotate-90")} />
          <span className="flex min-w-0 flex-col gap-px">
            <span className="truncate text-[12.5px] leading-4 font-semibold">Camera</span>
            {!folded && <span className="truncate text-[11px] leading-[14px] text-muted-foreground tabular-nums">{showcase.made ? "Automatic" : countOf(camera.shots.length, "shot")}</span>}
          </span>
        </button>
        {cycles > 1 &&
          (cycles <= MOST_CYCLES ? (
            <Segmented size="sm" label="Cycle of the tour" value={String(cycle)} onChange={(next) => camera.clock.pickCycle(Number(next))} choices={Array.from({ length: cycles }, (_, at) => ({ value: String(at + 1), label: String(at + 1) }))} />
          ) : (
            <Tool label="Next cycle of the tour" render={<Button variant="raised" size="sm" onClick={() => camera.clock.pickCycle((cycle % cycles) + 1)} />}>
              <span className="tabular-nums">
                {cycle} of {cycles}
              </span>
            </Tool>
          ))}
        {canEdit && !folded && (
          <span className="flex shrink-0">
            <Button variant="quiet" size="icon-sm" aria-label="Camera menu" aria-haspopup="menu" aria-expanded={menu?.of === "row"} onClick={(event) => onMenu({ of: "row", at: event.currentTarget })}>
              <Ellipsis />
            </Button>
            <Tool label="Add a shot here" render={<Button variant="quiet" size="icon-sm" disabled={!edits} aria-haspopup="dialog" aria-expanded={adding !== null} onClick={onAdd} />}>
              <Plus />
            </Tool>
          </span>
        )}
      </div>
      <div className="relative overflow-hidden border-b">
        <div
          role="group"
          aria-label="Shots on the timeline"
          className={cn("absolute inset-y-0 left-0", SLIDES)}
          style={{ width: wide }}
          // A double click on the row's empty space goes there and adds a shot.
          onDoubleClick={(event) => {
            if (!edits || !(event.target instanceof HTMLElement) || event.target.closest("button")) return;
            camera.clock.seek(zero + Math.min(timing.cycle - 0.01, Math.max(0, (event.clientX - event.currentTarget.getBoundingClientRect().left - PAD) / (perSecond || 1))));
            onAdd();
          }}
        >
          {lane.gaps.map(({ from, to }) => (
            <span key={`gap:${from}`} title="No shot here: the film skips this part" className="shot-gap absolute inset-y-1 grid place-items-center overflow-hidden" style={{ left: px(from), width: Math.max(0, px(to) - px(from) - SEAM) }}>
              {px(to) - px(from) > 40 && !folded && <ChevronsRight aria-hidden size={14} />}
            </span>
          ))}
          {[...(was ? [was] : []), ...before].map(({ from, to }) => (
            <span key={`was:${from}`} aria-hidden className="bar-was pointer-events-none absolute inset-y-1" style={{ left: px(from), width: Math.max(4, px(to) - px(from)) }} />
          ))}
          {lane.ways.map((way) => (
            <Way key={`way:${way.id}`} way={way} px={px} />
          ))}
          {lane.bars.map((bar) => (
            <ShotBlock
              key={bar.shot.id}
              bar={bar}
              left={px(bar.from)}
              width={Math.max(4, px(bar.to) - px(bar.from) - (bar.ends && bar.to < timing.cycle ? SEAM : 0))}
              folded={folded}
              camera={camera}
              canEdit={edits}
              ghost={camera.ghosts?.has(bar.shot.id) ?? false}
              onOpen={() => onOpen(bar.shot.id)}
              onMenu={(at) => onMenu({ of: "shot", id: bar.shot.id, at, splits: camera.splits() === bar.shot.id })}
              onGrab={(event, edge) => {
                const { cycle: own, from, to } = camera.spanOf(bar.shot);
                const start = (own - 1) * timing.cycle;
                grab(event, { id: bar.shot.id, from: start + from, to: start + to, edge, perSecond });
              }}
            />
          ))}
          {chips.map((way) => {
            const Icon = WAY_ICONS[way.way];
            const { label } = wayInOf(way.way);
            return (
              <button key={`chip:${way.id}`} type="button" aria-label={`Way in: ${label}`} title={way.skips ? `${label}: the film skips to the next shot` : `${label} into the next shot`} aria-haspopup="menu" aria-expanded={menu?.of === "way" && menu.id === way.id} onClick={(event) => onMenu({ of: "way", id: way.id, at: event.currentTarget })} className="seam-chip absolute top-3.5 z-[4] grid size-5 -translate-x-1/2 place-items-center" style={{ left: px((way.from + way.to) / 2) }}>
                <Icon aria-hidden size={12} />
              </button>
            );
          })}
          {adding && (
            <>
              <span aria-hidden className="shot-new pointer-events-none absolute inset-y-1 z-[2] bg-cover bg-center" style={{ left: px(adding.from), width: Math.max(4, px(Math.min(timing.cycle, adding.to)) - px(adding.from) - SEAM), ...(adding.picture && { backgroundImage: `url("${adding.picture}")` }) }} />
              <span aria-hidden data-new-shot="" className="primary absolute top-3 z-[5] grid size-6 -translate-x-1/2 place-items-center" style={{ left: px(adding.from) }}>
                <Plus size={14} />
              </span>
            </>
          )}
          <span aria-hidden {...AT_PLAYHEAD} className="pointer-events-none absolute inset-y-0 z-[3] w-px bg-primary" style={{ left: PLAYHEAD_X }} />
        </div>
        {children}
      </div>
    </div>
  );
}

/** The bars of shots a change of Kinora's touches that stand elsewhere, or not at all, once it is made. */
const movedBars = (now: readonly ShotBar[], then: readonly ShotBar[], changed: readonly ChangedShot[]) =>
  now.filter(({ shot, from, to }) => changed.some(({ id }) => id === shot.id) && !then.some((bar) => bar.shot.id === shot.id && Math.abs(bar.from - from) + Math.abs(bar.to - to) < 0.05));

/** Where a shot you let go of is kept: on what it snapped to, or else on a round time. */
function kept({ last, edge }: Held, { starts, ends }: { starts: readonly number[]; ends: readonly number[] }): { from: number; to?: number } {
  const { from, to } = last!;
  const settle = (at: number, points: readonly number[]) => (snapTo(at, points, 1e-6) !== null ? at : Math.round(at / NUDGE) * NUDGE);
  if (edge === "end") return { from, to: settle(to!, ends) };
  return { from: edge === null && ends.some((end) => Math.abs(end - from) < 1e-6) ? from : settle(from, starts), to };
}

/** How the film goes from one shot to the next: a line for a glide, a dark block for a fade, and nothing but the seam for a cut. */
function Way({ way: { way, from, to }, px }: { way: WayIn; px: Scale["px"] }) {
  if (way === "cut") return null;
  const [left, width] = [px(from), px(to) - px(from)];
  return <span aria-hidden className={cn("pointer-events-none absolute", way === "glide" ? "shot-glide inset-y-0 my-auto h-0.5" : "shot-fade inset-y-1")} style={{ left: left - SEAM, width: width + SEAM }} />;
}

type BlockProps = {
  bar: ShotBar;
  left: number;
  width: number;
  folded: boolean;
  camera: CameraLine;
  canEdit: boolean;
  /** Whether the shot is one of a change of Kinora's that waits, as it would be. */
  ghost: boolean;
  onOpen: () => void;
  onMenu: (at: { x: number; y: number }) => void;
  onGrab: (event: PointerEvent<HTMLElement>, edge: "start" | "end" | null) => void;
};

/** One shot on the row: its picture, its move, and as much of its words as fits. One of Kinora's that waits is washed light, with its number. */
function ShotBlock({ bar: { shot, n, from, to, starts, ends, covered }, left, width, folded, camera, canEdit, ghost, onOpen, onMenu, onGrab }: BlockProps) {
  const long = useLongPress(onMenu);
  const { touching, ...touch } = long;
  const { label, Icon } = MOVES[moveOf(shot)];
  const running = useSeen(camera, (seen) => seen.id === shot.id && !seen.gap);
  const room = covered || folded ? "picture" : roomFor(width, shot.title);
  const beside = room === "both" || room === "words";
  const said = `Shot ${n}: ${shot.title}, ${label}, ${from.toFixed(1)} to ${to.toFixed(1)} s${covered ? ", covered by a later shot" : ""}${ghost ? `, ${AGENT}\u2019s change` : ""}`;
  return (
    <button
      type="button"
      aria-label={said}
      title={said}
      aria-pressed={camera.chosenShot === shot}
      data-running={running || undefined}
      data-ghost={ghost || undefined}
      onClick={onOpen}
      onContextMenu={(event: MouseEvent) => {
        event.preventDefault();
        if (!touching()) onMenu({ x: event.clientX, y: event.clientY });
      }}
      {...touch}
      onPointerDown={(event) => {
        touch.onPointerDown(event);
        const edge = event.target instanceof HTMLElement ? (event.target.dataset.edge as "start" | "end" | undefined) : undefined;
        if (canEdit && event.button === 0) onGrab(event, edge ?? null);
      }}
      style={{ left, width }}
      className={cn("bar absolute overflow-hidden text-left", covered ? "z-[2] h-2.5 opacity-60" : "z-[1]", covered ? "bottom-1" : folded ? "inset-y-1.5" : "inset-y-1", canEdit && "cursor-grab touch-none active:cursor-grabbing")}
    >
      {!covered && !folded && <Picture camera={camera} shot={shot} end="start" className={cn("left-0", beside ? undefined : "right-0")} style={beside ? { width: PICTURE } : undefined} />}
      {room === "both" && <Picture camera={camera} shot={shot} end="end" className="right-0" style={{ width: PICTURE }} />}
      {ghost && !covered && (
        <span className="shot-ghost absolute inset-0 flex items-end justify-center gap-1 pb-1 in-aria-pressed:pl-1 text-[10px] leading-none font-semibold tabular-nums">
          {!folded && !beside && (
            <>
              {width >= GHOST_ICON && <Icon size={11} strokeWidth={2.25} className="shrink-0" />}
              {n}
            </>
          )}
        </span>
      )}
      {beside && (
        <span className="absolute inset-y-0 flex flex-col justify-center gap-0.5" style={{ left: PICTURE + 9, right: room === "both" ? PICTURE + 6 : 6 }}>
          <span className="truncate text-xs leading-4 font-medium">{ghost ? `${n} · ${shot.title}` : shot.title}</span>
          <span className="flex items-center gap-1 text-[11px] leading-[14px] text-muted-foreground">
            <Icon size={12} className="shrink-0" />
            <span className="truncate">{label}</span>
          </span>
        </span>
      )}
      {!ghost && (room === "title" || room === "icon") && (
        <span className="shot-shade absolute inset-0 flex items-end gap-1 pb-1 pl-1.5 text-[11px] leading-none font-medium text-paper peer-data-loading:bg-none peer-data-loading:text-muted-foreground">
          <Icon size={12} strokeWidth={2.4} className="shrink-0" />
          {room === "title" && <span className="truncate pb-px">{shot.title}</span>}
        </span>
      )}
      {canEdit && !covered && starts && <span data-edge="start" aria-hidden className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize" />}
      {canEdit && !covered && ends && <span data-edge="end" aria-hidden className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize" />}
    </button>
  );
}

/** A shot's first or last picture on its bar, full height, with the light of something loading until it is there. */
function Picture({ camera, shot, end, className, style }: { camera: CameraLine; shot: TourShot; end: "start" | "end"; className?: string; style?: { width: number } }) {
  const picture = usePicture(camera, shot, end);
  return (
    <span aria-hidden data-loading={!picture || undefined} className={cn("peer pointer-events-none absolute inset-y-0 bg-cover bg-center", className)} style={{ ...style, ...(picture && { backgroundImage: `url("${picture}")` }) }}>
      {!picture && <span className="skel block size-full [--skel-corner:0px]" />}
    </span>
  );
}

/** The shot's keys while one is chosen: they act on it as they act on a chosen step. Says whether the key was one of them. */
export function pressShot(event: KeyboardEvent | globalThis.KeyboardEvent, camera: CameraLine): boolean {
  const { chosenShot } = camera;
  if (!chosenShot) return false;
  const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (event.shiftKey && way) {
    const { cycle, from } = camera.spanOf(chosenShot);
    // One of a step at the very start stands half a second before the cycle.
    camera.put(chosenShot.id, cycle, Math.max(Math.min(0, from), from + way * NUDGE));
    return true;
  }
  if (event.shiftKey || (event.key !== "Delete" && event.key !== "Backspace")) return false;
  camera.remove(chosenShot.id);
  return true;
}
