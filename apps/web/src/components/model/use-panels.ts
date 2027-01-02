"use client";

import { type PanelId, type PanelPlaces } from "@kinemate/schema";
import { type RefObject, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { useFold } from "@/components/app-shell/app-shell";
import { useSavedChoices } from "@/components/saved-choices";
import { useBox } from "@/hooks/use-box";
import { useKept } from "@/hooks/use-kept";
import { useKeptWidth } from "@/hooks/use-kept-width";
import { useRoomy } from "@/hooks/use-roomy";
import { CORNERS_KEY, type Drop, EDGE, frontOf, type Ground, moved, placesFor, shareStack, type Side, SIDE_WIDTH, sideOf, stackOf, STRIP, without } from "./panels";

export type StagePage = "model" | "look" | "motion" | "compare" | "make";
export type Point = { x: number; y: number };
const SIDES = ["left", "right"] as const;
const ALL_HERE: readonly PanelId[] = [];

const parsed = <T,>(text: string | null, or: T): T => {
  try {
    return { ...or, ...(JSON.parse(text ?? "{}") as T) };
  } catch {
    return or;
  }
};

/**
 * Where the panels beside the 3D view stand on this page, and everything that moves them. Their
 * places are a setting, saved on this computer. What you leave open, how wide each side is, where
 * its halves meet and where a floating panel stands are how this browser is laid out, so it keeps
 * them. In a window too narrow for docked panels, and on a phone, every panel floats, and the saved
 * places wait for a wider one.
 *
 * `here` says which panels have something to show now. `bottom` is how much of the stage the
 * timeline takes. `linked`: the page opened from a link to one part, whose details then show. `lacks`:
 * the panels this page never has. They take no room here, and keep their places on the other pages. Give the same list each time.
 */
export function usePanels({ page, linked, phone, stage, bottom, here, lacks = ALL_HERE, onFloat }: { page: StagePage; linked: boolean; phone: boolean; stage: RefObject<HTMLElement | null>; bottom: number; here: (id: PanelId) => boolean; lacks?: readonly PanelId[]; /** Hears that you let a panel float. */ onFloat?: (id: PanelId) => void }) {
  const { choices, choose } = useSavedChoices();
  const { covers } = useFold();
  const roomy = useRoomy();
  const docks = roomy && !phone;
  const saved = choices.panels;
  const all = useMemo(() => (docks ? saved : placesFor("float")), [docks, saved]);
  const places = useMemo(() => without(all, lacks), [all, lacks]);
  /** The panels you opened, the last one first: of the panels that share a place, the first of these is in front. */
  const [recent, setRecent] = useState<readonly PanelId[]>(page === "make" ? ["chat"] : page === "look" || linked ? ["details"] : []);
  const [chatFloats, setChatFloats] = useState(false);
  // Another page shuts the chat, so the page shows its own panels.
  const [pageWas, setPageWas] = useState(page);
  if (pageWas !== page) {
    setPageWas(page);
    setRecent(page === "look" ? ["details"] : []);
    setChatFloats(false);
  }
  const [foldKept, keepFold] = useKept(`km-panels-${page}`);
  const folds = useMemo(() => parsed<Partial<Record<Side, boolean>>>(foldKept, {}), [foldKept]);
  const [leftWidth, setLeftWidth] = useKeptWidth("km-panels-left", SIDE_WIDTH.left);
  const [rightWidth, setRightWidth] = useKeptWidth("km-panels-right", SIDE_WIDTH.right);
  const [splitKept, keepSplit] = useKept("km-panels-split");
  const split = useMemo(() => parsed<Record<Side, number>>(splitKept, { left: 0.5, right: 0.5 }), [splitKept]);
  const [atKept, keepAt] = useKept(CORNERS_KEY);
  const at = useMemo(() => parsed<Partial<Record<PanelId, Point>>>(atKept, {}), [atKept]);
  const box = useBox(stage);

  const width = { left: leftWidth, right: rightWidth };
  /** Whether a side is folded to its strip: as you left it on this page, else open where the page needs it. */
  const foldedOf = (side: Side) => folds[side] ?? !places[side].flat().some((id) => id === (page === "look" ? "details" : "parts") || (page === "make" && id === "chat") || (linked && id === "details"));
  const sides = Object.fromEntries(
    SIDES.map((side) => {
      const stacks = places[side];
      const used = stacks.length > 0;
      const open = used && !foldedOf(side);
      // The strip names the panels of a folded side, and of one whose panels share a place: there it stands beside the open panels too.
      const beside = stacks.some((stack) => stack.length > 1) ? STRIP : 0;
      const strip = used && !open ? STRIP : beside;
      return [side, { stacks, used, open, strip, beside, width: width[side], covers: strip + (open ? width[side] : 0) }];
    }),
  ) as Record<Side, { stacks: PanelPlaces["left"]; used: boolean; open: boolean; strip: number; beside: number; width: number; covers: number }>;

  /** The panels in front now, one for each stack of an open side. */
  const fronts = new Set(SIDES.flatMap((side) => (sides[side].open ? sides[side].stacks.flatMap((stack) => frontOf(stack, recent, here) ?? []) : [])));
  const floats = (id: PanelId) => places.float.includes(id);
  /** With panels at the sides the timeline runs from edge to edge under them; with none it floats too. */
  const flush = docks && (sides.left.used || sides.right.used);
  const fold = (side: Side, shut: boolean) => keepFold(JSON.stringify({ ...folds, [side]: shut }));
  /** Opens a panel: its side unfolds and it comes to the front. A floating chat opens. */
  const show = (id: PanelId) => {
    setRecent((now) => (now[0] === id ? now : [id, ...now.filter((other) => other !== id)]));
    const side = sideOf(places, id);
    if (side && !sides[side].open) fold(side, false);
    if (id === "chat" && !side) setChatFloats(true);
  };
  /** Puts a panel away: its side folds. A floating chat shuts. On the Look page a chat that stood over the look settings gives them their place back. */
  const hide = (id: PanelId) => {
    const side = sideOf(places, id);
    if (page === "look" && id === "chat" && shareStack(places, "chat", "details")) show("details");
    else if (side) fold(side, true);
    else if (id === "chat") setChatFloats(false);
  };
  const chatOpen = floats("chat") ? chatFloats : fronts.has("chat");

  /** The stage, for a panel you drag over it. */
  const ground = (): Ground | null =>
    box && {
      width: box.width,
      height: Math.max(200, box.height - bottom),
      open: { left: sides.left.open ? sides.left.covers : 0, right: sides.right.open ? sides.right.covers : 0 },
      split,
      strip: { left: sides.left.strip, right: sides.right.strip },
    };
  /** Lands a panel you dragged: in its new place, or floating with its corner at `corner`. */
  const land = (id: PanelId, drop: Drop, corner: Point) => {
    if (drop.to === "stay") return;
    // The page is drawn anew before the next picture, so a floating card never shows at its old place for a moment.
    flushSync(() => {
      const next = moved(all, id, drop);
      if (drop.to === "float") {
        keepAt(JSON.stringify({ ...at, [id]: corner }));
        if (id === "chat") setChatFloats(true);
        onFloat?.(id);
      } else {
        fold(drop.to, false);
        setRecent((now) => [id, ...now.filter((other) => other !== id)]);
      }
      if (JSON.stringify(next) !== JSON.stringify(all)) choose({ panels: next });
    });
  };
  return {
    docks,
    places,
    sides,
    fronts,
    chatOpen,
    floats,
    show,
    hide,
    ground,
    land,
    at,
    box,
    split,
    flush,
    /** How much of the stage's foot the timeline takes: what stands above it ends there. */
    dock: bottom && bottom + (flush ? 0 : EDGE),
    setWidth: (side: Side, next: number) => (side === "left" ? setLeftWidth : setRightWidth)(next),
    setSplit: (side: Side, next: number) => keepSplit(JSON.stringify({ ...split, [side]: Math.min(0.75, Math.max(0.25, next)) })),
    /** Which stack of its side a panel stands in. */
    stack: (side: Side, id: PanelId) => stackOf(places, side, id),
    /** How far the app's side panel lies over the stage: what stands at the left steps out from under it. */
    nav: phone ? 0 : covers,
    /** How the stage's own things move aside: as wide as the panels at each side, 0 while they float. */
    left: sides.left.covers,
    right: sides.right.covers,
  };
}
export type Panels = ReturnType<typeof usePanels>;

/** Where the pointer is on an element, in pixels from its top left. */
export function pointOn(element: HTMLElement, event: { clientX: number; clientY: number }): Point {
  const box = element.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
}

