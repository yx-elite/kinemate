import { PANEL_LAYOUTS, type PanelId, type PanelPlaces } from "@kinemate/schema";
import { t } from "@kinemate/words";

export type Side = "left" | "right";
/** One of the ready-made places in Settings. */
export type PanelLayout = keyof typeof PANEL_LAYOUTS;

/** Where a panel you drag would land: where it was, floating, on a side, over or under what stands there, or as a tab beside another panel. */
export type Drop = { to: "stay" } | { to: "float" } | { to: Side; at: "all" | "above" | "below" } | { to: Side; join: PanelId };

/** How wide a side may be, and how wide a dragged panel's place is on an empty one. The left one starts as wide as the timeline's names. */
export const SIDE_WIDTH = { left: { least: 220, start: 260, most: 480 }, right: { least: 296, start: 312, most: 560 } } as const;
/** How wide the strip of upright names is. */
export const STRIP = 32;
/** How far the floating cards stand from the stage's edge, in pixels. */
export const EDGE = 12;
/** Where this browser keeps the corners of the floating panels you moved. */
export const CORNERS_KEY = "km-panels-at";
/** How far from the stage's edge a dragged panel starts to dock there, in pixels. */
const REACH = 120;

/** The side a panel stands on, or null while it floats. */
export const sideOf = (places: PanelPlaces, id: PanelId): Side | null => (["left", "right"] as const).find((side) => places[side].some((stack) => stack.includes(id))) ?? null;

/** Which stack of its side a panel is in, 0 at the top. */
export const stackOf = (places: PanelPlaces, side: Side, id: PanelId) => places[side].findIndex((stack) => stack.includes(id));

/** Whether two panels stand in one place, so only one of them shows at a time. */
export function shareStack(places: PanelPlaces, one: PanelId, other: PanelId) {
  const side = sideOf(places, one);
  return side !== null && stackOf(places, side, one) === stackOf(places, side, other);
}

/** The places as a page shows them that has no panel of `ids`, such as one with no chat. The places themselves stay as they are, for the other pages. */
export function without(places: PanelPlaces, ids: readonly PanelId[]): PanelPlaces {
  if (ids.length === 0) return places;
  const kept = (stack: readonly PanelId[]) => stack.filter((id) => !ids.includes(id));
  const side = (stacks: PanelPlaces["left"]) => stacks.map(kept).filter((stack) => stack.length > 0);
  return { left: side(places.left), right: side(places.right), float: kept(places.float) };
}

/** The ready-made places these are, or null for places of your own. */
export function layoutOf(places: PanelPlaces): PanelLayout | null {
  const same = JSON.stringify(plain(places));
  return (Object.keys(PANEL_LAYOUTS) as PanelLayout[]).find((name) => JSON.stringify(plain(PANEL_LAYOUTS[name])) === same) ?? null;
}
const plain = ({ left, right, float }: { left: unknown; right: unknown; float: readonly PanelId[] }) => ({ left, right, float: [...float].toSorted() });

/** The places with panel `id` moved to where it was dropped. What it leaves empty closes up. */
export function moved(places: PanelPlaces, id: PanelId, drop: Drop): PanelPlaces {
  if (drop.to === "stay") return places;
  const out = (side: Side) => places[side].map((stack) => stack.filter((panel) => panel !== id)).filter((stack) => stack.length > 0);
  const next: PanelPlaces = { left: out("left"), right: out("right"), float: places.float.filter((panel) => panel !== id) };
  if (drop.to === "float") return { ...next, float: [...next.float, id] };
  const side = next[drop.to];
  if ("join" in drop) return { ...next, [drop.to]: side.map((stack) => (stack.includes(drop.join) ? [...stack, id] : stack)) };
  if (side.length === 0) return { ...next, [drop.to]: [[id]] };
  // A side splits into two at most: what stood there shares the other half.
  const rest = side.length < 2 ? side : [side.flat()];
  return { ...next, [drop.to]: drop.at === "below" ? [...rest, [id]] : [[id], ...rest] };
}

export type Box = { x: number; y: number; width: number; height: number };
/** The stage while you drag a panel over it: its size, how far down the sides reach, how wide each open side is (0 while empty or folded), and where its two halves meet. */
export type Ground = { width: number; height: number; open: Record<Side, number>; split: Record<Side, number>; strip: Record<Side, number> };

/**
 * Where panel `id` lands when you let go of it at (x, y) on the stage, and the box to light up there.
 * Near an empty side it takes all of it. Over a side with panels, the top and the bottom third split
 * it in half, and the middle makes it a tab. Over the strip that holds its own name it stays where it
 * is, so a small slip on a name moves nothing. Anywhere else it floats, with no box.
 */
export function dropAt(places: PanelPlaces, id: PanelId, { x, y }: { x: number; y: number }, ground: Ground): { drop: Drop; box: Box | null } {
  const side = x < Math.max(REACH, ground.open.left) ? "left" : x > ground.width - Math.max(REACH, ground.open.right) ? "right" : null;
  if (!side || x < 0 || y < 0 || x > ground.width || y > ground.height + REACH) return { drop: { to: "float" }, box: null };
  if (side === sideOf(places, id) && (side === "left" ? x : ground.width - x) <= ground.strip[side]) return { drop: { to: "stay" }, box: null };
  const width = ground.open[side] || SIDE_WIDTH[side].start;
  const box = (top: number, height: number): Box => ({ x: side === "left" ? 0 : ground.width - width, y: top, width, height });
  const others = places[side].map((stack) => stack.filter((panel) => panel !== id)).filter((stack) => stack.length > 0);
  if (others.length === 0) return { drop: { to: side, at: "all" }, box: box(0, ground.height) };
  const down = y / ground.height;
  const half = Math.round(ground.height / 2);
  if (down < 0.3) return { drop: { to: side, at: "above" }, box: box(0, half) };
  if (down > 0.7) return { drop: { to: side, at: "below" }, box: box(half, ground.height - half) };
  const cut = Math.round(ground.height * ground.split[side]);
  const at = others.length === 2 && y > cut ? 1 : 0;
  const [top, height] = others.length === 1 ? [0, ground.height] : at === 0 ? [0, cut] : [cut, ground.height - cut];
  return { drop: { to: side, join: others[at][0] }, box: box(top, height) };
}

/** The panels of a stack that can show now, and which of them is in front: the one you opened last, else the first. */
export function frontOf(stack: readonly PanelId[], recent: readonly PanelId[], here: (id: PanelId) => boolean): PanelId | undefined {
  const there = stack.filter(here);
  return recent.find((id) => there.includes(id)) ?? there[0];
}

/** The names of the ready-made places, in the order Settings and the Display card list them. */
export const layoutChoices = (): { value: PanelLayout; label: string }[] => [
  { value: "sides", label: t("settings.appearance.panels.sides") },
  { value: "float", label: t("settings.appearance.panels.float") },
  { value: "right", label: t("settings.appearance.panels.right") },
];

/** The ready-made places as places of their own, to save. */
export const placesFor = (layout: PanelLayout): PanelPlaces => structuredClone(PANEL_LAYOUTS[layout]) as unknown as PanelPlaces;
