"use client";

import { above, type FilmHiding, filmHides, hiddenBy, isUnder, onLine, sameContents, type TourShot, type TreeNode } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { hiddenParts } from "@/components/model/hidden-parts";
import { designName, indexTree, type TreeIndex } from "@/components/model/tree-rows";
import type { HiddenParts, ShownHiding } from "@/components/model/use-hidden-parts";
import { type FilmLists, hidingNothing, hidingOnly, shotHiding, showingAll, tourHiding } from "@/lib/film-hiding";
import { childrenIn } from "@/lib/hidden-paths";
import { changeShot } from "@/lib/tour-edits";
import { type CameraLine, useSeen } from "./use-camera-line";
import type { Showcase } from "./use-showcase";

/** Where the film hides a part: in every shot of the tour, or only in the one at the playhead. */
export type FilmScope = "tour" | "shot";

/** One row of a list of what a film hides: a part or sub-assembly, or all copies of one that are on the list. */
export type HiddenRow = { key: string; label: string; paths: string[]; /** How many parts it stands for, and that in short: "1,172" inside a sub-assembly, "×17" for copies. */ parts: number; amount: string; /** It shows again in this shot. */ shown?: true };

/** What a shot hides: the parts only it does, those the whole tour hides, and how many parts that is in all. */
export type ShotHidden = { own: HiddenRow[]; tour: HiddenRow[]; count: number };

/** The rows for the parts at `paths`, one to a design. A part that the machine no longer has gets none. */
function hiddenRows(index: TreeIndex, paths: readonly string[], shown?: true): HiddenRow[] {
  const byDesign = new Map<string, TreeNode[]>();
  for (const path of paths) {
    const node = index.nodes.get(path);
    if (!node) continue;
    const copies = byDesign.get(node.design);
    if (copies) copies.push(node);
    else byDesign.set(node.design, [node]);
  }
  return [...byDesign.values()].map((copies) => {
    const [first] = copies as [TreeNode];
    const parts = copies.reduce((sum, { path, kind }) => sum + (kind === "part" ? 1 : (index.inside.get(path) ?? 0)), 0);
    return {
      key: `${shown ? "shown" : "hidden"}:${first.path}`,
      label: copies.length > 1 ? designName(first.name) : first.name,
      paths: copies.map(({ path }) => path),
      parts,
      amount: copies.length > 1 ? `×${numberText(copies.length)}` : first.kind === "part" ? "" : numberText(parts),
      ...(shown && { shown }),
    };
  });
}

const largest = (rows: HiddenRow[]) => rows.toSorted((a, b) => b.parts - a.parts);

/** How many parts a film hides. */
const partsIn = (film: FilmHiding, nodes: TreeNode[]) => (film.hides.length > 0 ? hiddenParts(hiddenBy(film), nodes) : 0);

/** The lists of a tour that hides `whole`: of the whole tour, and of each shot, found once, as a machine may have 10,000 parts and the timeline draws often. */
function hiddenLists(index: TreeIndex, nodes: TreeNode[], whole: readonly string[] | undefined) {
  const found = new WeakMap<TourShot, ShotHidden>();
  const hiding = new Set(whole);
  /** The sub-assemblies with a part inside that the whole tour hides. */
  const holding = new Set((whole ?? []).flatMap(above));
  const find = (shot: TourShot): ShotHidden => {
    const again = new Set(shot.shows);
    const stays = (whole ?? []).filter((path) => !isUnder(again, path));
    // What the tour no longer hides shows in every shot, whatever this one says of it.
    const shows = (shot.shows ?? []).filter((path) => isUnder(hiding, path) || holding.has(path));
    return {
      own: largest(hiddenRows(index, shot.hides ?? [])),
      tour: largest([...hiddenRows(index, stays), ...hiddenRows(index, shows, true)]),
      count: partsIn(filmHides({ hides: whole }, shot), nodes),
    };
  };
  return {
    tour: { rows: largest(hiddenRows(index, whole ?? [])), count: partsIn(filmHides({ hides: whole }), nodes) },
    of(shot: TourShot) {
      const lists = found.get(shot) ?? find(shot);
      found.set(shot, lists);
      return lists;
    },
  };
}

/** The last change of what the film hides, for the note that says it and offers the other place. */
type Changed = { tourId: string; scope: FilmScope; hides: boolean; paths: readonly string[]; shot: string | null; before: FilmLists; after: FilmLists };

type Input = {
  showcase: Showcase;
  camera: CameraLine;
  nodes: TreeNode[];
  /** What you hid for yourself, and the fasteners, which hide as a group in the film too. */
  mine: HiddenParts;
  canEdit: boolean;
};

/**
 * What the film of the open tour hides, for the screens: the parts tree and its keys while the stage shows the film,
 * a part's menu, the shot's card and the tour's menu. Every change goes to the tour, as one undo step, in the
 * whole tour or in the shot at the playhead (`scope`), and a note over the film says where.
 */
export function useFilmHiding({ showcase, camera, nodes, mine, canEdit }: Input) {
  const { tour, timing } = showcase;
  const { asFilm: on, shots, hides: whole, hidingOf } = camera;
  const locked = !canEdit || camera.waiting !== null;
  const { fastenerGroup } = mine;
  const [picked, pick] = useState<FilmScope>("tour");
  if (!on && picked !== "tour") pick("tour");
  /** Whether no shot stands at the playhead. */
  const noShot = useSeen(camera, ({ id, gap }) => id === null || gap);
  const scope = noShot ? "tour" : picked;
  /** The shot at the playhead when it has a list of its own: only then another shot there changes what is hidden. */
  const ownId = useSeen(camera, ({ id, gap }) => (!gap && shots.some((shot) => shot.id === id && (shot.hides || shot.shows)) ? id : null));
  const ownShot = shots.find(({ id }) => id === ownId);
  const hiding = hidingOf(ownShot);
  const isHidden = useMemo(() => hiddenBy(hiding), [hiding]);
  /** Whether a part or sub-assembly stands on the film's list itself. The parts inside one, and the fasteners, are only hidden with it. */
  const isListed = useMemo(() => {
    const lists = hiddenBy(filmHides({ hides: whole }, ownShot));
    return (path: string) => {
      const [parent] = above(path);
      return lists(path) && !(parent && lists(parent));
    };
  }, [whole, ownShot]);
  const count = useMemo(() => (on ? hiddenParts(isHidden, nodes) : 0), [on, isHidden, nodes]);
  const index = useMemo(() => indexTree(nodes), [nodes]);
  const childrenOf = useMemo(() => childrenIn(nodes), [nodes]);
  const fasteners = useMemo(() => new Set(fastenerGroup), [fastenerGroup]);
  const [changed, setChanged] = useState<Changed | null>(null);
  const lists = useMemo(() => hiddenLists(index, nodes, whole), [index, nodes, whole]);
  /** What you hid for yourself, but for the fasteners as a group, and how many parts that is. */
  const own = useMemo(() => {
    const hides = mine.hidden.filter((path) => !fasteners.has(path));
    return { hides, count: partsIn({ hides, shows: [] }, nodes) };
  }, [mine.hidden, fasteners, nodes]);

  /** The id of the shot at the playhead now, or null. */
  const shotNow = () => {
    const { id, gap } = camera.seen.now();
    return gap ? null : id;
  };
  /** What a film hides besides the fasteners. */
  const besides = (shot?: TourShot): FilmHiding => filmHides({ hides: whole }, shot);

  const known = (paths: readonly string[]) => paths.filter((path) => index.nodes.has(path));

  /** The lists of `from` with the parts at `paths` hidden, or shown, in `where`. A tour made from the motion becomes your own once a shot of it does so. */
  const changedLists = (from: FilmLists, where: FilmScope, shotId: string | null, paths: readonly string[], hides: boolean): FilmLists => {
    if (where === "tour") return tourHiding(from, paths, hides, childrenOf);
    return withShot(from, shotId, (shot) => shotHiding(shot, from.hides ?? [], paths, hides));
  };
  /** The same with other lists for the shot `id`, on the tour's line. */
  const withShot = (from: FilmLists, id: string | null, to: (shot: TourShot) => Pick<TourShot, "hides" | "shows">): FilmLists => {
    const line = from.shots ? onLine(from.shots, timing) : showcase.settled();
    const shot = line.find((one) => one.id === id);
    const own = shot && to(shot);
    const changes = own && !sameContents(own, { hides: shot.hides, shows: shot.shows });
    return changes ? { hides: from.hides, shots: changeShot(line, shot.id, own, timing) } : from;
  };
  /** Makes a change, unless one of Kinora's waits, and gives what the tour hid before and hides after it. */
  const make = (to: (from: FilmLists) => FilmLists) => (locked ? null : showcase.changeHiding(to));
  /** Hides the parts at `paths` in `where`, or shows them again: gives whether it could. */
  const change = (paths: readonly string[], hides: boolean, where: FilmScope, shot = shotNow()): boolean => {
    // The fasteners hide as a group: no tour says anything of them then.
    const found = known(paths).filter((path) => !fasteners.has(path));
    if (found.length === 0) {
      if (paths.some((path) => fasteners.has(path))) toast(t("tour.hidden.fasteners"), { description: t("tour.hidden.fastenersAbout") });
      return false;
    }
    const made = make((from) => changedLists(from, where, shot, found, hides));
    if (!made) return false;
    setChanged({ tourId: tour.id, scope: where, hides, paths: found, shot, ...made });
    return true;
  };
  /** Whether all the parts at `paths` are hidden in the shot with the id `shot`, or in the whole tour with none. */
  const allHidden = (paths: readonly string[], shot?: string) => paths.every(hiddenBy(besides(shots.find(({ id }) => id === shot))));

  /** The note stays only while the film shows and the tour is as that change left it: an undo takes it away too. Once gone it never comes back. */
  const said = changed && on && !locked && changed.tourId === tour.id && sameContents(changed.after.hides, tour.hides) && sameContents(changed.after.shots, tour.shots) ? changed : null;
  if (changed && !said) setChanged(null);

  return {
    /** Whether the stage hides what the film hides, so the parts tree, its keys and the menus are about the film. */
    on,
    /** Whether nothing of it can be changed now: you only watch, or a change of Kinora's waits. */
    locked,
    canEdit,
    scope,
    noShot,
    setScope: pick,
    /** What the parts tree and its foot show while the stage is about the film, in place of what you hid for yourself. */
    shown: {
      count,
      isHidden,
      isListed,
      only: null,
      showOnly: mine.showOnly,
      fasteners: fastenerGroup.length,
      showFasteners: mine.showFasteners,
      showAllName: t(`tour.hidden.showEvery.${scope}`),
      ...(!locked && {
        toggle: (paths: readonly string[]) => void change(paths, !paths.every(isHidden), scope),
        showAll: () => void make((from) => (scope === "tour" ? hidingNothing(from) : withShot(from, shotNow(), () => showingAll(from.hides)))),
      }),
    } satisfies ShownHiding,
    change,
    allHidden,
    shotNow,
    /** What a shot hides, as its card lists it. */
    of: lists.of,
    /** What the whole tour hides, as its menu lists it. */
    ofTour: lists.tour,
    /** How many parts you hid for yourself. */
    mine: own.count,
    /** Has the whole tour hide just those. */
    takeMine: () => void make((from) => hidingOnly(from, known(own.hides))),
    showAll: () => void make(hidingNothing),
    /** The last change, while it is as it was left, and the way to have it in the other place instead. */
    said: said && {
      key: said,
      words: t(said.hides ? `tour.hidden.notes.hidden.${said.scope}` : `tour.hidden.notes.shown.${said.scope}`),
      instead: t(`tour.hidden.instead.${said.scope}`),
      /** Undefined where no shot is there to have it. */
      swap:
        said.scope === "tour" && said.shot === null
          ? undefined
          : () => {
              const other = said.scope === "tour" ? "shot" : "tour";
              const made = make(() => changedLists(said.before, other, said.shot, said.paths, said.hides));
              if (made) setChanged({ ...said, scope: other, after: made.after });
            },
      done: () => setChanged(null),
    },
  };
}

export type FilmHidingState = ReturnType<typeof useFilmHiding>;
