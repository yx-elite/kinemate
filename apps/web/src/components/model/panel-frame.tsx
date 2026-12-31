"use client";

import type { PanelId } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { AppWindow, PanelLeft, PanelRight, Rows2, SquareStack } from "lucide-react";
import { type CSSProperties, type HTMLAttributes, type PointerEvent, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { useThumb } from "@/hooks/use-thumb";
import { EASING_FLUID, lessMotion } from "@/lib/glide";
import { typing } from "@/lib/shortcuts";
import { useStored, type ValueStore, valueStore } from "@/lib/value-store";
import type { AnimatedIcon } from "@/components/still-icon";
import { useIconHover } from "@/components/animated-icon";
import { type PanelPlace, PanelProvider } from "./panel";
import { type MenuAnchor, type MenuEntry, PartMenu } from "./part-menu";
import { type Box, type Drop, dropAt, EDGE, type Side, SIDE_WIDTH, sideOf, STRIP } from "./panels";
import { type Panels, type Point, pointOn } from "./use-panels";

/** How much of the left side's top the module's name bar takes, once it stands there. */
const NAME_ROOM = 44;
/** How far you pull a title before its panel lifts, so a click stays a click. */
const LIFT = 5;
/** How a panel glides from its old place to a new one. */
const GLIDE_MS = 480;

/** What a panel is called on this page, and its icon. */
export type PanelName = { label: string; icon: AnimatedIcon };
export type PanelNames = Record<PanelId, PanelName>;

/** What you drag now: the panel, the pointer on the stage, and where it would land. */
type Dragged = { id: PanelId; at: Point; hold: Point; docked: boolean; drop: Drop; box: Box | null };

/** The panel being dragged, outside React's state: it changes with every move of the pointer, and only the layer that draws it listens. */
const dragStore = () => valueStore<Dragged | null>(null);
type DragStore = ValueStore<Dragged | null>;

const within = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value));

/** The click that ends a drag is no click: without this, a name you drag and let go over itself would open or fold its panel too. */
function hushClick() {
  const over = new AbortController();
  const { signal } = over;
  window.addEventListener("click", (click) => click.stopPropagation(), { capture: true, signal });
  for (const up of ["pointerup", "pointercancel"]) window.addEventListener(up, () => setTimeout(() => over.abort()), { signal });
}

/** What you take a panel by: its title row (in `place`), or its upright name on a strip (`name`). A pull lifts the panel, a right-click lists its places. */
export type PanelGrips = { place: (id: PanelId) => PanelPlace; name: (id: PanelId) => HTMLAttributes<HTMLElement>; layer: ReactNode; dragged: DragStore };

export function usePanelGrips(panels: Panels, stage: RefObject<HTMLElement | null>, names: PanelNames): PanelGrips {
  const [store] = useState(dragStore);
  const [menu, setMenu] = useState<{ id: PanelId; at: MenuAnchor } | null>(null);
  const latest = useRef(panels);
  useEffect(() => {
    latest.current = panels;
  });
  /** Stops a drag that goes on as the stage goes. */
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const take = (id: PanelId, event: PointerEvent<HTMLElement>, byName: boolean) => {
    const from = event.target as Element;
    if (event.button !== 0 || !panels.docks || (!byName && from.closest("button, a, input, textarea, [role=slider]"))) return;
    const frame = byName ? event.currentTarget : event.currentTarget.closest<HTMLElement>("[data-panel]");
    const ground = stage.current;
    if (!frame || !ground) return;
    const start = { x: event.clientX, y: event.clientY };
    const own = frame.getBoundingClientRect();
    const docked = byName || frame.dataset.panel !== "float";
    // A docked panel is lifted as a small card that keeps the pointer near its left, or near its right from the strip at the right; a floating one moves itself.
    const hold = docked ? { x: byName && sideOf(panels.places, id) === "right" ? 64 : Math.min(40, start.x - own.left), y: 16 } : { x: start.x - own.left, y: start.y - own.top };
    const root = document.documentElement;
    let lifted = false;
    const move = (next: globalThis.PointerEvent) => {
      if (!lifted && Math.hypot(next.clientX - start.x, next.clientY - start.y) < LIFT) return;
      if (!lifted) hushClick();
      lifted = true;
      root.dataset.dragging = "";
      if (!docked) frame.style.translate = `${next.clientX - start.x}px ${next.clientY - start.y}px`;
      const at = pointOn(ground, next);
      const now = latest.current;
      const over = now.ground();
      store.put({ id, at, hold, docked, ...(over ? dropAt(now.places, id, at, over) : { drop: { to: "float" }, box: null }) });
    };
    const end = (landed: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, { capture: true });
      stop.current = null;
      delete root.dataset.dragging;
      const last = store.now();
      store.put(null);
      if (landed && lifted && last) {
        const size = ground.getBoundingClientRect();
        const width = docked ? SIDE_WIDTH.right.start : own.width;
        latest.current.land(id, last.drop, { x: within(last.at.x - hold.x, 8, size.width - width - 8), y: within(last.at.y - hold.y, 8, size.height - 80) });
      }
      frame.style.translate = "";
    };
    const drop = () => end(true);
    const cancel = () => end(false);
    const key = (pressed: KeyboardEvent) => {
      if (pressed.key !== "Escape") return;
      pressed.preventDefault();
      pressed.stopPropagation();
      cancel();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, { capture: true });
    stop.current = cancel;
  };

  const grip = (id: PanelId, byName = false): HTMLAttributes<HTMLElement> => ({
    onPointerDown: (event) => take(id, event as PointerEvent<HTMLElement>, byName),
    onContextMenu(event) {
      // A field in the title, such as a shot's, has the system's own menu.
      if (!panels.docks || typing(event.target)) return;
      event.preventDefault();
      setMenu({ id, at: { x: event.clientX, y: event.clientY } });
    },
  });
  return {
    place: (id) => {
      const side = sideOf(panels.places, id);
      return { id, side, grip: grip(id), onFold: () => panels.hide(id) };
    },
    name: (id) => grip(id, true),
    dragged: store,
    layer: (
      <>
        <DragLayer store={store} names={names} />
        <PartMenu anchor={menu?.at ?? null} title={menu ? names[menu.id].label : undefined} entries={menu ? placesOf(menu.id, panels, names) : []} onClose={() => setMenu(null)} />
      </>
    ),
  };
}

/** The places a panel can go to, as menu rows: the same as dragging it there. */
function placesOf(id: PanelId, panels: Panels, names: PanelNames): MenuEntry[] {
  const { places, land } = panels;
  const side = sideOf(places, id);
  const to = (next: Side): MenuEntry => {
    const others = places[next].flat().filter((other) => other !== id);
    return { label: t(`model.panels.${next}`), icon: next === "left" ? PanelLeft : PanelRight, on: side === next, onClick: () => side !== next && land(id, others[0] ? { to: next, join: others[0] } : { to: next, at: "all" }, { x: EDGE, y: 60 }) };
  };
  const mates = side ? places[side].flat().filter((other) => other !== id) : [];
  const own = side ? places[side].find((stack) => stack.includes(id))! : [];
  const shared = own.length > 1;
  return [
    to("left"),
    to("right"),
    { label: t("model.panels.floating"), icon: AppWindow, on: side === null, onClick: () => side && land(id, { to: "float" }, { x: Math.max(EDGE, panels.left + EDGE), y: 60 }) },
    ...(side && mates.length > 0
      ? [
          "line" as const,
          shared
            ? { label: t("model.panels.split"), icon: Rows2, onClick: () => land(id, { to: side, at: "below" }, { x: 0, y: 0 }) }
            : { label: t("model.panels.share", { panel: names[mates[0]].label }), icon: SquareStack, onClick: () => land(id, { to: side, join: mates[0] }, { x: 0, y: 0 }) },
        ]
      : []),
  ];
}

/** What shows while you drag a panel: the box where it would land, and, for a docked one, a small card with its name under the pointer. */
function DragLayer({ store, names }: { store: DragStore; names: PanelNames }) {
  const now = useSyncExternalStore(store.watch, store.now, () => null);
  // The box keeps its last place while it fades out.
  const [last, setLast] = useState<{ box: Box; words: string } | null>(null);
  const words = now && wordsOf(now.drop, names);
  if (now?.box && (now.box !== last?.box || words !== last.words)) setLast({ box: now.box, words: words! });
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-40 overflow-clip">
      {last && (
        <div data-on={now?.box ? "" : undefined} className="drop-box on-stage" style={{ transform: `translate(${last.box.x}px, ${last.box.y}px)`, width: last.box.width, height: last.box.height }}>
          <span className="tip px-2.5 py-1 text-(length:--fs-row) font-medium">{last.words}</span>
        </div>
      )}
      {now?.docked && (
        <div className="absolute top-0 left-0 will-change-transform" style={{ transform: `translate(${now.at.x - now.hold.x}px, ${now.at.y - now.hold.y}px)` }}>
          <DragCard name={names[now.id]} />
        </div>
      )}
    </div>
  );
}

/** The small card you drag in place of a docked panel. */
function DragCard({ name: { label, icon: Icon } }: { name: PanelName }) {
  return (
    <div className="menu drag-card flex h-9 items-center gap-2 px-3 text-(length:--fs-name) font-semibold">
      <Icon size={14} />
      {label}
    </div>
  );
}

const wordsOf = (drop: Drop, names: PanelNames) => (drop.to === "float" || drop.to === "stay" ? "" : "join" in drop ? t("model.panels.beside", { panel: names[drop.join].label }) : drop.at === "above" ? t("model.panels.topHalf") : drop.at === "below" ? t("model.panels.bottomHalf") : t(`model.panels.${drop.to}`));

/** An element glides from where it last stood to where it stands now each time `key` changes, on the graphics chip alone. */
function useGlideOver(ref: RefObject<HTMLElement | null>, key: string) {
  const was = useRef<{ key: string; x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const now = { key, x: element.offsetLeft, y: element.offsetTop };
    const from = was.current;
    was.current = now;
    if (!from || from.key === key || element.offsetWidth === 0 || lessMotion()) return;
    const [dx, dy] = [from.x - now.x, from.y - now.y];
    if (Math.abs(dx) + Math.abs(dy) < 3) return void element.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
    // On its way it is a card of its own, so its words never cross the bare machine.
    element.dataset.gliding = "";
    const glide = element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }], { duration: GLIDE_MS, easing: EASING_FLUID, composite: "add" });
    glide.onfinish = () => delete element.dataset.gliding;
  });
}

/**
 * A panel in its place: on a side of the stage, in front of the panels that share the place or
 * hidden behind them, or floating as a card. It is the same element wherever it stands, so a chat
 * goes on and a tree stays open when you move it, and it glides from one place to the next.
 *
 * `float` is how it looks while it floats: `corner` the CSS of its usual corner, used until you put
 * it somewhere yourself; `bare` when what is in it draws its own card.
 */
export function PanelFrame({
  id,
  label,
  panels,
  place,
  float,
  shown = true,
  children,
}: {
  id: PanelId;
  label?: string;
  panels: Panels;
  place: PanelPlace;
  float: { corner: CSSProperties; /** How far it steps to the left, such as beside the open chat. */ aside?: number; width?: number; bare?: boolean; tall?: boolean; open?: boolean; onWidth?: (width: number) => void; range?: { least: number; start: number; most: number }; resize?: string };
  /** False while every panel steps aside, such as during a tour. */
  shown?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const { side } = place;
  /** The stage above the timeline. In numbers, not in a variable on the stage: that would make the browser work out everything on it anew with each move of an edge. */
  const above = `100% - ${panels.dock}px`;
  const stack = side ? panels.stack(side, id) : 0;
  useGlideOver(ref, side ? `${side}/${stack}/${panels.sides[side].stacks.length}` : "float");
  const moved = panels.at[id];
  const edge = moved || float.corner.left !== undefined ? "right" : "left";
  const { dragging, edge: resize } = useResizeEdge({
    label: float.resize ?? t("model.panels.resize"),
    side: edge,
    width: float.width ?? 0,
    least: float.range?.least ?? 0,
    most: float.range?.most ?? 0,
    onWidth: (width) => float.onWidth?.(width),
    onReset: () => float.range && float.onWidth?.(float.range.start),
  });
  if (side) {
    const { open, stacks, width, beside } = panels.sides[side];
    const front = panels.fronts.has(id);
    const cut = panels.split[side] * 100;
    // The module's name stands on top of the left side, so what is at its top starts under it.
    const top = stack === 0 ? (side === "left" ? NAME_ROOM : 0) : `calc((${above}) * ${cut / 100})`;
    const high = stacks.length === 1 ? `calc(${above} - ${typeof top === "number" ? top : 0}px)` : stack === 0 ? `calc((${above}) * ${cut / 100} - ${typeof top === "number" ? top : 0}px)` : `calc((${above}) * ${1 - cut / 100})`;
    return (
      <section
        ref={ref}
        data-panel={side}
        aria-label={label}
        inert={!front || !shown}
        style={{ [side]: beside, top, height: high, width, transform: slid(open && shown, side, width + beside, panels.nav) }}
        // Folded, the one in front stays drawn until it has slid out: `flow` holds it back.
        className={cn("panel-dock on-stage flow absolute flex flex-col overflow-hidden", (!front || !shown) && (open && shown ? "panel-behind" : "invisible"))}
      >
        <PanelProvider value={place}>{children}</PanelProvider>
      </section>
    );
  }
  const spot: CSSProperties = moved ? { left: `min(${moved.x}px, calc(100% - ${(float.width ?? 312) + EDGE}px))`, top: `min(${moved.y}px, calc(${above} - 160px))` } : float.corner;
  const top = moved ? `min(${moved.y}px, calc(${above} - 160px))` : `${float.corner.top ?? 60}px`;
  const shut = float.open === false || !shown;
  /** How far it steps out from under the app's side panel, which lies over the stage. In its usual corner it also keeps beside the panels docked there, and to the left of the open chat. */
  const step = moved ? Math.max(0, panels.nav + EDGE - moved.x) : edge === "right" ? panels.nav + panels.left : -(panels.right + (float.aside ?? 0));
  return (
    <section
      ref={ref}
      data-panel="float"
      aria-label={label}
      inert={shut}
      data-shut={shut ? "" : undefined}
      style={{
        ...spot,
        transform: step ? `translateX(${step}px)` : undefined,
        width: float.width,
        maxWidth: `calc(100% - ${2 * EDGE + Math.abs(step)}px)`,
        // A card in its usual corner keeps off the stage's tools under it.
        maxHeight: `calc(${above} - ${top} - ${float.bare && !moved ? "3.5rem" : `${EDGE}px`})`,
        ...(float.tall && { height: moved ? `min(560px, calc(${above} - ${top} - ${EDGE}px))` : `calc(${above} - ${top} - 3.5rem)` }),
      }}
      className={cn("absolute flex flex-col", float.bare ? "pointer-events-none" : "menu overflow-hidden p-0", float.open !== undefined ? "panel-unfold" : cn("flow", shut && "invisible opacity-0"), dragging && "select-none")}
    >
      <PanelProvider value={place}>{children}</PanelProvider>
      {float.onWidth && <div {...resize} className={cn("pull-edge focus-ring absolute inset-y-3 w-2", edge === "right" ? "right-0 [--line:calc(100%-2px)]" : "left-0 [--line:0px]")} />}
    </section>
  );
}

/** Where something that stands on a side is: in place, beside the app's side panel when that lies over the stage, or slid out by its own width. */
const slid = (shown: boolean, side: Side, out: number, nav: number) => {
  const by = shown ? (side === "left" ? nav : 0) : side === "left" ? -out : out;
  return by ? `translateX(${by}px)` : undefined;
};

/**
 * One side of the stage: the ground its panels stand on, the edge you drag to make it wider, the
 * line between its halves, and the strip of upright names, which opens a panel of a folded side and
 * brings one of those that share a place to the front. You drag a panel by its name there too.
 */
export function PanelSide({ side, panels, names, grips, here, shown }: { side: Side; panels: Panels; names: PanelNames; grips: Pick<PanelGrips, "name" | "dragged">; here: (id: PanelId) => boolean; shown: boolean }) {
  const { stacks, used, open, width, strip, beside } = panels.sides[side];
  const range = SIDE_WIDTH[side];
  const bottom = panels.dock;
  const { edge } = useResizeEdge({ label: t(side === "left" ? "model.panels.resizeLeft" : "model.panels.resizeRight"), side: side === "left" ? "right" : "left", width, least: range.least, most: range.most, onWidth: (next) => panels.setWidth(side, next), onReset: () => panels.setWidth(side, range.start) });
  if (!used) return null;
  return (
    <>
      <div style={{ [side]: beside, bottom, width, transform: slid(open && shown, side, width + beside, panels.nav) }} data-side={side} className={cn("panel-ground on-stage flow absolute top-0", !(open && shown) && "invisible")} />
      {open && shown && <div {...edge} style={{ [side]: beside + width - 4, bottom, transform: slid(true, side, 0, panels.nav) }} className={cn("pull-edge on-stage flow focus-ring absolute top-0 z-20 w-2", side === "right" && "[--line:50%]")} />}
      {stacks.length > 1 && open && shown && <SplitEdge side={side} panels={panels} beside={beside} />}
      <nav aria-label={t(side === "left" ? "model.panels.leftNames" : "model.panels.rightNames")} data-side={side} inert={!strip || !shown} data-under-name={side === "left" && open ? "" : undefined} style={{ transform: slid(strip > 0 && shown, side, STRIP, panels.nav), [side]: 0, bottom, "--name-room": `${NAME_ROOM}px` } as CSSProperties} className={cn("panel-ground on-stage flow absolute top-0 flex w-8 flex-col", !strip && "invisible")}>
        {stacks.map((stack, at) => (
          <StripGroup key={stack.join()} under={at === 0 && side === "left" && open} grow={stacks.length > 1 && open ? (at === 0 ? panels.split[side] : 1 - panels.split[side]) : undefined}>
            {({ flat }) =>
              stack.map((id) => (
                <StripName key={id} name={names[id]} on={panels.fronts.has(id)} flat={flat} side={side} disabled={!here(id)} grip={grips.name(id)} dragged={grips.dragged} id={id} onClick={() => (panels.fronts.has(id) ? panels.hide(id) : panels.show(id))} />
              ))
            }
          </StripGroup>
        ))}
      </nav>
    </>
  );
}

/** The names of the panels that share one place, with the raised look sliding to the one in front. */
function StripGroup({ grow, under, children }: { grow?: number; /** Whether it starts under the module's name. */ under: boolean; children: (thumb: { flat: boolean }) => ReactNode }) {
  const { track, thumb, placed } = useThumb<HTMLDivElement>("[aria-pressed=true]", [children]);
  return (
    <div ref={track} style={{ flexBasis: grow === undefined ? undefined : `${grow * 100}%`, transform: under ? `translateY(${NAME_ROOM - 4}px)` : undefined }} className="flow relative isolate flex flex-col gap-1 p-0.75 pt-1.5">
      {thumb}
      {children({ flat: placed })}
    </div>
  );
}

/** One upright name: a click opens or folds its panel, and a pull drags the panel elsewhere. Its icon plays while you point at it. */
function StripName({ id, name: { label, icon: Icon }, on, flat, side, disabled, grip, dragged, onClick }: { id: PanelId; name: PanelName; on: boolean; flat: boolean; side: Side; disabled: boolean; grip: HTMLAttributes<HTMLElement>; dragged: DragStore; onClick: () => void }) {
  const { ref, hover } = useIconHover();
  const lifted = useStored(dragged, (now) => now?.id === id);
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      title={t(on ? "model.panels.fold" : "model.panels.open", { panel: label })}
      onClick={onClick}
      className={cn("item relative flex w-6.5 touch-none flex-col items-center gap-1.5 py-2 text-(length:--fs-row) font-medium transition-[background-color,box-shadow,opacity] select-none disabled:opacity-40", flat && "segment-flat", lifted && "opacity-35")}
      {...grip}
      {...hover}
    >
      <Icon ref={ref} size={14} />
      {/* Latin letters lie on their side, and read up on the left. Chinese ones stand upright, one under the other, on both sides. */}
      <span className={cn("leading-4 [writing-mode:vertical-rl]", side === "left" && "[&:not(:lang(zh))]:rotate-180")}>{label}</span>
    </button>
  );
}

/** The line between the two halves of a side: drag it to share the room, double-click to halve it again. */
function SplitEdge({ side, panels, beside }: { side: Side; panels: Panels; beside: number }) {
  const high = panels.ground()?.height ?? 600;
  const now = Math.round(high * panels.split[side]);
  const { edge } = useResizeEdge({ label: t("model.panels.resizeHalves"), side: "top", width: high - now, least: Math.round(high * 0.25), most: Math.round(high * 0.75), onWidth: (below) => panels.setSplit(side, 1 - below / high), onReset: () => panels.setSplit(side, 0.5) });
  return <div {...edge} style={{ [side]: beside, width: panels.sides[side].width, top: `calc((100% - ${panels.dock}px) * ${panels.split[side]} - 4px)`, transform: slid(true, side, 0, panels.nav) }} className="panel-split pull-edge on-stage flow focus-ring absolute z-20 h-2" />;
}

/**
 * The timeline's place along the foot: right across it when panels are docked (`flush`), else a card.
 * The app's side panel lies over the stage while it is open, so a flush timeline starts beside it
 * (`nav`). It takes its new width at once and then slides there on the graphics chip, with a piece of
 * plain ground at its right end that fills the gap until it has arrived.
 */
export function DockPlace({ nav, flush, away, children }: { nav: number; flush: boolean; away: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const was = useRef(nav);
  useLayoutEffect(() => {
    const from = was.current;
    was.current = nav;
    if (!flush || from === nav || from * nav !== 0 || lessMotion()) return;
    ref.current?.animate([{ transform: `translateX(${from - nav}px)` }, { transform: "translateX(0)" }], { duration: 420, easing: EASING_FLUID });
  }, [nav, flush]);
  return (
    <div ref={ref} style={flush ? { left: nav } : undefined} className={cn("pointer-events-none absolute flex flex-col", flush ? "right-0 bottom-0 left-0" : "inset-x-3 bottom-3", away && "invisible")}>
      {children}
      {flush && nav > 0 && <div aria-hidden data-side="bottom" style={{ width: nav }} className="panel-ground on-stage absolute inset-y-0 left-full" />}
    </div>
  );
}
