"use client";

import type { ChangedShot, TourLook, TourShot, TourTransition } from "@kinemate/schema";
import { factsText, t } from "@kinemate/words";
import { cn } from "cn";
import { Blend, ChevronRight, ChevronsRight, Clapperboard, Copy, Ellipsis, FastForward, Glasses, type LucideIcon, MessageCircle, Play, Plus, Repeat, RotateCcw, Scissors, Spline, SquareSplitHorizontal, Trash2, Type } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, useState } from "react";
import { toast } from "sonner";
import { AppDialog } from "@/components/app-dialog";
import { DeleteForm } from "@/components/delete-form";
import { type MenuAnchor, type MenuEntry, PartMenu } from "@/components/model/part-menu";
import { Tool } from "@/components/model/stage-tools";
import { Segmented } from "@/components/segmented";
import { type CameraMove, MoveGrid, moveName, moveOf, MOVES, wayInOf, waysIn } from "@/components/tour/camera-moves";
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
import { laneOf, roomFor, type ShotBar, type WayIn } from "./camera-layout";
import { SIZES, stays } from "./lane";
import { NUDGE } from "./layout";
import { type RowScale, SLIDES, SNAP } from "./scale";
import { textWidth } from "./text-width";
import { PAD } from "./use-window";
import { fixed } from "./words";

/** How tall the row is, with its shots' pictures, and folded: then with the room for the choice of a cycle beside its name, 24 px. */
const TALL = 44;
const FOLDED = 32;
/** How wide a picture stands beside a shot's words, in pixels: a wide one, 36 px high. */
const PICTURE = 64;
/** The room between two shots, so two that follow each other read as one film with a seam. */
const SEAM = 2;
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

/** A stretch of the cycle, in seconds to a tenth. */
const stretch = ({ from, to }: { from: number; to: number }) => ({ from: fixed(from, 1), to: fixed(to, 1) });

/** What of the row a menu is about: a shot, how the film goes into one, or the row itself. */
type Menu = { of: "shot"; id: string; at: MenuAnchor; /** Whether the playhead stands where this shot can be split. */ splits: boolean } | { of: "way"; id: string; at: MenuAnchor } | { of: "row"; at: MenuAnchor };

/**
 * The camera's row, under the ruler: the tour's shots as pictures, over the time each one shows.
 * Drag one to move it, pull either end to stretch it. Between two shots a line is a glide, a dark block a
 * fade, and a seam a cut; zoomed in, a small button on each opens how the film goes in. A quiet hatch is a part that no shot
 * shows, which the film skips. A shot that a later one covers shows as a slim, faint bar. **+** adds
 * a shot from the view you see now, at the playhead.
 *
 * It gives the timeline what it draws there: the row at the ruler's scale, what the foot says in a few pieces, and the
 * chosen shot's step, which a line ties it to.
 */
export function useCameraRow({ camera, showcase, canEdit, selected, onOpen, onPlay, onPause, onAsk }: Input): { row: (scale: RowScale) => ReactNode; foot?: string[]; tie: { from: number; step: string } | null; add: () => void } {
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
  const waysMenu = (shot: TourShot): MenuEntry[] => waysIn().map(({ value, label, time }) => ({ id: value, label, icon: WAY_ICONS[value], detail: time, on: (shot.transition ?? "glide") === value }));
  const intoBy = (id: string) => (way: string) => camera.change(id, { transition: way as TourTransition });
  const shotMenu = (shot: TourShot, splits: boolean): MenuEntry[] => {
    const glass = seeThroughOf(shot, selected);
    const play = {
      label: t("timeline.camera.playHere"),
      icon: Play,
      onClick: () => {
        onOpen(shot.id);
        onPlay();
      },
    };
    if (!edits) return [play];
    return [
      play,
      { label: t("timeline.camera.split"), icon: SquareSplitHorizontal, shortcut: "splitShot", disabled: !splits, onClick: camera.split },
      { label: t("timeline.camera.duplicate"), icon: Copy, disabled: !camera.canCopy(shot.id), onClick: () => camera.copy(shot.id) },
      "line",
      { label: t("tour.card.wayIn"), icon: WAY_ICONS[shot.transition ?? "glide"], detail: wayInOf(shot.transition).label, sub: waysMenu(shot), onSub: intoBy(shot.id) },
      { label: t("tour.card.seeThrough"), icon: Glasses, detail: glass.choices.find(({ value }) => value === glass.value)?.label, sub: glass.choices.map(({ value, label }) => ({ id: value, label, on: value === glass.value })), onSub: (next) => camera.change(shot.id, glass.pick(next)) },
      "line",
      { label: t("timeline.camera.delete"), icon: Trash2, shortcut: "deleteStep", disabled: camera.shots.length < 2, onClick: () => camera.remove(shot.id) },
    ];
  };
  const rowMenu: MenuEntry[] = [
    { label: t("timeline.camera.playTour"), icon: FastForward, shortcut: "tour", onClick: () => showcase.play() },
    "line",
    { label: t("timeline.camera.words"), icon: Type, detail: t(`tour.looks.${showcase.look}`), sub: TOUR_LOOKS.map((value) => ({ id: value, label: t(`tour.looks.${value}`), on: value === showcase.look })), onSub: (look) => showcase.changeLook(look as TourLook) },
    { label: t("timeline.camera.addCycle"), icon: Repeat, disabled: !edits, onClick: camera.addCycle },
    ...(onAsk ? [{ label: t("timeline.camera.ask"), icon: MessageCircle, onClick: onAsk }] : []),
    ...(showcase.made ? [] : (["line", { label: t("timeline.camera.remake"), icon: RotateCcw, disabled: !edits, onClick: () => setAsking(true) }] as const)),
  ];
  const about = menu && menu.of !== "row" ? shotOf(menu.id) : undefined;
  const span = about && camera.spanOf(about);

  const row = (scale: RowScale) => (
    <CameraRow scale={scale} camera={camera} showcase={showcase} canEdit={canEdit} edits={edits} folded={foldKept === "shut"} onFold={(shut) => keepFold(shut ? "shut" : "open")} adding={adding} onAdd={add} onOpen={onOpen} menu={menu} onMenu={setMenu}>
      <Popover open={adding !== null} onOpenChange={(open) => !open && setAdding(null)}>
        <PopoverContent anchor={() => document.querySelector("[data-new-shot]")} side="top" sideOffset={16} collisionPadding={12} aria-label={t("tour.newShot")} className="w-76">
          <p className="px-2 pt-1 pb-1.5 text-xs text-muted-foreground tabular-nums">{t("timeline.camera.newShotAt", { seconds: adding ? fixed(adding.from, 1) : "" })}</p>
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
            <SquareSplitHorizontal aria-hidden />
            {t("timeline.camera.splitHere")}
            <Keys id="splitShot" className="ml-auto" />
          </button>
        </PopoverContent>
      </Popover>
      <PartMenu
        anchor={menu?.at ?? null}
        title={about && span ? (menu?.of === "way" ? t("tour.card.wayIn") : `${about.title} · ${t("common.times.to", stretch(span))}`) : undefined}
        entries={menu?.of === "row" ? rowMenu : about ? (menu?.of === "way" ? waysMenu(about).map((entry) => (entry === "line" ? entry : { ...entry, onClick: () => intoBy(about.id)(entry.id!) })) : shotMenu(about, menu?.of === "shot" && menu.splits)) : []}
        onClose={() => setMenu(null)}
      />
      <AppDialog open={asking} onOpenChange={setAsking}>
        {(close) => (
          <DeleteForm
            title={t("timeline.camera.remakeTitle")}
            description={t("timeline.camera.remakeAbout")}
            submitLabel={t("timeline.camera.remakeButton")}
            onDelete={async () => {
              showcase.changeShots(null);
              return () => {
                close();
                toast.success(t("timeline.camera.remade"));
              };
            }}
          >
            {t("timeline.camera.remakeWarning")}
          </DeleteForm>
        )}
      </AppDialog>
    </CameraRow>
  );

  const foot = adding
    ? [t("timeline.camera.newShotRuns", stretch(adding))]
    : chosenShot && chosen
      ? [chosenShot.title, moveName(moveOf(chosenShot)) + (camera.walk ? ` ${t("common.metres", { value: fixed(camera.walk.way.length, 1) })}` : ""), t("common.times.arrow", stretch(chosen))]
      : showcase.made && camera.shots.length > 0
        ? [t(edits ? "timeline.camera.madeChange" : "timeline.camera.made")]
        : undefined;
  return { row, foot, tie: chosenShot?.step && chosen && chosen.cycle === camera.cycle && !chosen.covered ? { from: chosen.from, step: chosenShot.step } : null, add };
}

type RowProps = {
  scale: RowScale;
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
  const { px, perSecond, wide, zoomed, names } = scale;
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
  /** A way in has a button where the gap has the room, or on a cut's seam once the shots beside it are wide. Else it is in the shot's menu and its panel. */
  const roomy = ({ way, from, to }: WayIn) => (way === "cut" ? perSecond > 24 : px(to) - px(from) > 26);
  const chips = zoomed && edits && !folded ? lane.ways.filter(roomy).filter(({ from, to }, at, all) => at === 0 || px((from + to) / 2) - px((all[at - 1]!.from + all[at - 1]!.to) / 2) > 26) : [];
  return (
    <div className="grid shrink-0 border-b" style={{ gridTemplateColumns: `${names}px 1fr`, height: tall + 1 }}>
      <div className={cn("flex min-w-0 items-center gap-1 border-r pl-3", canEdit && !folded ? "pr-1" : "pr-1.5")}>
        <button type="button" aria-expanded={!folded} aria-label={t(folded ? "timeline.camera.unfold" : "timeline.camera.fold")} onClick={() => onFold(!folded)} className={cn("group/fold focus-ring flex flex-1 items-center self-stretch text-left", cycles === 1 ? "min-w-0" : "min-w-min")}>
          {/* What the row is, and while you point at it, that it folds. */}
          <span aria-hidden className="tl-mark mr-2 shrink-0">
            <Clapperboard size={12} className="group-hover/fold:opacity-0 group-focus-visible/fold:opacity-0" />
            <ChevronRight size={12} className={cn("text-muted-foreground opacity-0 group-hover/fold:opacity-100 group-focus-visible/fold:opacity-100", !folded && "rotate-90")} />
          </span>
          {/* Named and counted as the headings of the rows under it. */}
          <span className="shrink-0 whitespace-nowrap text-(length:--fs-note) font-semibold">{t("timeline.camera.name")}</span>
          {cycles === 1 && (
            <span title={showcase.made ? t("timeline.camera.automaticHint") : t("counts.shots", { count: camera.shots.length })} className="ml-1.5 truncate text-(length:--fs-note) text-muted-foreground tabular-nums">
              {showcase.made ? t("timeline.camera.automatic") : camera.shots.length}
            </span>
          )}
        </button>
        {cycles > 1 &&
          (cycles <= MOST_CYCLES ? (
            // What the numbers are stands before them, where it has the room: else it wraps out of sight. Slim, so it fits the folded row too and nothing moves as the row folds.
            <span className="-m-0.5 flex h-7 min-w-0 flex-row-reverse flex-wrap items-center gap-x-1.5 gap-y-4 overflow-hidden p-0.5 text-(length:--fs-note) text-muted-foreground" title={t("timeline.camera.cycleHint")}>
              <Segmented size="sm" label={t("timeline.camera.cycles")} value={String(cycle)} onChange={(next) => camera.clock.pickCycle(Number(next))} choices={Array.from({ length: cycles }, (_, at) => ({ value: String(at + 1), label: String(at + 1) }))} className="[&>*]:h-[18px] [&>*]:px-2 [&>*]:text-(length:--fs-note)" />
              <span>{t("timeline.camera.cycle")}</span>
            </span>
          ) : (
            <Tool label={t("timeline.camera.nextCycle")} render={<Button variant="raised" size="sm" onClick={() => camera.clock.pickCycle((cycle % cycles) + 1)} />}>
              <span className="tabular-nums">{t("timeline.camera.cycleOf", { cycle, cycles })}</span>
            </Tool>
          ))}
        {canEdit && !folded && (
          <span className="flex shrink-0">
            <Button variant="quiet" size="icon-sm" aria-label={t("timeline.camera.menu")} aria-haspopup="menu" aria-expanded={menu?.of === "row"} onClick={(event) => onMenu({ of: "row", at: event.currentTarget })}>
              <Ellipsis />
            </Button>
            <Tool label={t("timeline.camera.add")} render={<Button variant="quiet" size="icon-sm" disabled={!edits} aria-haspopup="dialog" aria-expanded={adding !== null} onClick={onAdd} />}>
              <Plus />
            </Tool>
          </span>
        )}
      </div>
      <div className="tl-lanes relative overflow-clip">
        <div
          role="group"
          aria-label={t("timeline.camera.shots")}
          data-hue="grey"
          {...SLIDES}
          className="absolute inset-y-0 left-0 will-change-transform"
          style={{ width: wide }}
          // A double click on the row's empty space goes there and adds a shot.
          onDoubleClick={(event) => {
            if (!edits || !(event.target instanceof HTMLElement) || event.target.closest("button")) return;
            camera.clock.seek(zero + Math.min(timing.cycle - 0.01, Math.max(0, (event.clientX - event.currentTarget.getBoundingClientRect().left - PAD) / (perSecond || 1))));
            onAdd();
          }}
        >
          {lane.gaps.map(({ from, to }) => (
            <span key={`gap:${from}`} title={t("timeline.camera.gap")} className="shot-gap absolute inset-y-1 grid place-items-center overflow-hidden" style={{ left: px(from), width: Math.max(0, px(to) - px(from) - SEAM) }}>
              {px(to) - px(from) > 28 && <ChevronsRight aria-hidden size={14} />}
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
            const wayIn = { way: wayInOf(way.way).label };
            return (
              <button key={`chip:${way.id}`} type="button" aria-label={t("timeline.camera.wayInNow", wayIn)} title={t(way.skips ? "timeline.camera.waySkips" : "timeline.camera.wayNext", wayIn)} aria-haspopup="menu" aria-expanded={menu?.of === "way" && menu.id === way.id} onClick={(event) => onMenu({ of: "way", id: way.id, at: event.currentTarget })} className="seam-chip absolute top-3 z-[3] grid size-5 place-items-center" style={{ left: px((way.from + way.to) / 2) - 10 }}>
                <Icon aria-hidden size={12} />
              </button>
            );
          })}
          {adding && (
            <>
              <span aria-hidden className="shot-new pointer-events-none absolute inset-y-1 z-[2] bg-cover bg-center" style={{ left: px(adding.from), width: Math.max(4, px(Math.min(timing.cycle, adding.to)) - px(adding.from) - SEAM), ...(adding.picture && { backgroundImage: `url("${adding.picture}")` }) }} />
              <span aria-hidden data-new-shot="" className="shot-plus absolute top-2.5 z-[5] grid size-6 place-items-center" style={{ left: px(adding.from) - 12 }}>
                <Plus size={14} />
              </span>
            </>
          )}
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
function Way({ way: { way, from, to }, px }: { way: WayIn; px: RowScale["px"] }) {
  if (way === "cut") return null;
  const [left, width] = [px(from), px(to) - px(from)];
  return <span aria-hidden className={cn("pointer-events-none absolute", way === "glide" ? "shot-glide inset-y-0 my-auto h-px" : "shot-fade inset-y-1")} style={{ left: left - SEAM, width: width + SEAM }} />;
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
  const move = moveOf(shot);
  const { Icon } = MOVES[move];
  const label = moveName(move);
  const running = useSeen(camera, (seen) => seen.id === shot.id && !seen.gap);
  const room = covered || folded ? "picture" : roomFor(width);
  const beside = room === "words";
  /** Folded, a shot is one line: its move, and its name where there is room for it. */
  const named = folded && !covered && width >= 64;
  /** One of Kinora's that waits says its number too, as its change does. */
  const name = ghost ? `${n} · ${shot.title}` : shot.title;
  // What stays in sight is moved outside React, so what fills its bar instead is a new element (`key`), with no move left on it.
  const { letters } = SIZES.small;
  const [wide, slim] = [Math.min(width, PICTURE + 16 + textWidth(name, letters)), Math.min(width, 36 + textWidth(name, letters))];
  const said = factsText([t("timeline.camera.shot", { n, title: shot.title }), label, t("common.times.to", stretch({ from, to })), ...(covered ? [t("timeline.camera.covered")] : []), ...(ghost ? [t("timeline.dock.change")] : [])]);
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
      className={cn("bar absolute overflow-hidden text-left", covered ? "z-[2] h-2 opacity-60" : "z-[1]", covered ? "bottom-1" : "inset-y-1", canEdit && "cursor-grab touch-none active:cursor-grabbing")}
    >
      {!covered && !folded && <Picture key={beside ? "stays" : "still"} camera={camera} shot={shot} stays={beside ? stays(left, width, PICTURE, "start") : undefined} className={cn("left-0", beside ? "shot-picture" : "right-0")} style={beside ? { width: PICTURE } : undefined} />}
      {ghost && !covered && !folded && (
        <span className="shot-ghost absolute inset-0 flex items-end justify-center gap-1 pb-1 text-(length:--fs-note) leading-none font-semibold tabular-nums">
          {!beside && (
            <>
              {width >= GHOST_ICON && <Icon size={12} strokeWidth={2.25} className="shrink-0" />}
              {n}
            </>
          )}
        </span>
      )}
      {folded && !covered && width >= 16 && (
        <span key={named ? "stays" : "still"} {...(named && stays(left, width, 28, "start"))} className={cn("absolute inset-y-0 left-0 flex items-center justify-center", named ? "w-7" : "w-full")}>
          <Icon size={12} className="shrink-0" />
        </span>
      )}
      {named && (
        <span {...stays(left, width, slim, "start")} className="absolute inset-y-0 left-7 flex w-max items-center text-(length:--fs-note) font-medium" style={{ maxWidth: width - 36 }}>
          <span className="truncate">{name}</span>
        </span>
      )}
      {beside && (
        <span {...stays(left, width, wide, "start")} className="absolute inset-y-0 flex w-max flex-col justify-center" style={{ left: PICTURE + 8, maxWidth: width - PICTURE - 16 }}>
          <span className="truncate leading-4 font-medium text-foreground">{name}</span>
          <span className="flex items-center gap-1 text-(length:--fs-note) leading-[14px] text-muted-foreground">
            <Icon size={12} className="shrink-0" />
            <span className="truncate">{label}</span>
          </span>
        </span>
      )}
      {!ghost && room === "icon" && (
        <span className="shot-shade absolute inset-0 flex items-end pb-1 pl-1.5 text-paper peer-data-loading:bg-none peer-data-loading:text-muted-foreground">
          <Icon size={12} strokeWidth={2.4} className="shrink-0" />
        </span>
      )}
      {canEdit && !covered && starts && <span data-edge="start" aria-hidden className="bar-grip absolute inset-y-0 left-0 z-[2] w-2 -scale-x-100" />}
      {canEdit && !covered && ends && <span data-edge="end" aria-hidden className="bar-grip absolute inset-y-0 right-0 z-[2] w-2" />}
    </button>
  );
}

/** What a shot starts with, on its bar: full height and never stretched, with the light of something loading until it is there. */
function Picture({ camera, shot, stays, className, style }: { camera: CameraLine; shot: TourShot; /** Keeps it in sight while the view's edge cuts its bar. */ stays?: object; className?: string; style?: { width: number } }) {
  const picture = usePicture(camera, shot, "start");
  return (
    <span aria-hidden {...stays} data-loading={!picture || undefined} className={cn("peer pointer-events-none absolute inset-y-0 bg-cover bg-center", className)} style={{ ...style, ...(picture && { backgroundImage: `url("${picture}")` }) }}>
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
