import { above, type ChangedHides, isUnder, type Tour, type TourShot } from "@kinemate/schema";
import { hide, show } from "./hidden-paths";

/** What a tour hides: in every shot, and more, or some of it shown again, in single ones. */
export type FilmLists = Pick<Tour, "hides" | "shots">;
type ShotLists = Pick<TourShot, "hides" | "shows">;
type Paths = readonly string[];
const NONE: Paths = [];

/** A list as the file keeps it: not at all while it is empty. */
const kept = (paths: Paths) => (paths.length > 0 ? [...paths] : undefined);
/** Whether a shot says something of its own of what it hides. */
const hasOwn = ({ hides, shows }: ShotLists) => hides !== undefined || shows !== undefined;

/**
 * What a shot of its `own` lists says once the parts at `paths`, with all inside them, hide in it, or show with
 * `hides` false, in a tour that hides `whole`. Only what differs from the whole tour is kept: a part the tour hides
 * anyway leaves the shot's list, and so does one shown again that nothing hides any more.
 */
export function shotHiding(own: ShotLists, whole: Paths, paths: Paths, hides: boolean): ShotLists {
  const changed = new Set(paths);
  const stays = (list: Paths = NONE) => list.filter((path) => !isUnder(changed, path));
  const hiding = new Set([...stays(own.hides), ...(hides ? paths : NONE)]);
  const showing = new Set([...stays(own.shows), ...(hides ? NONE : paths)]);
  const tour = new Set(whole);
  /** The sub-assemblies with a part inside that the whole tour hides. */
  const holding = new Set(whole.flatMap(above));
  /** Whether a part would hide in the shot with no word of its own: as what it sits in, or else as in the whole tour. */
  const hidesAnyway = (path: string) => {
    const nearest = above(path).find((at) => hiding.has(at) || showing.has(at));
    return nearest === undefined ? isUnder(tour, path) : hiding.has(nearest);
  };
  return {
    hides: kept([...hiding].filter((path) => !hidesAnyway(path))),
    shows: kept([...showing].filter((path) => hidesAnyway(path) || holding.has(path))),
  };
}

/** A tour that hides `whole`, with each shot of its own lists still as it was but for the parts at `paths`, which hide, or show, there too. */
function withWhole({ shots }: FilmLists, whole: Paths, paths: Paths, hides: boolean): FilmLists {
  return { hides: kept(whole), shots: shots?.map((shot) => (hasOwn(shot) ? { ...shot, ...shotHiding(shot, whole, paths, hides) } : shot)) };
}

/** The lists of a tour once the parts at `paths` hide in every shot of it, or show with `hides` false. `childrenOf` gives the paths right inside a sub-assembly. */
export function tourHiding(tour: FilmLists, paths: Paths, hides: boolean, childrenOf: (path: string) => Paths): FilmLists {
  const was = tour.hides ?? NONE;
  return withWhole(tour, hides ? hide(was, paths) : show(was, paths, childrenOf), paths, hides);
}

/** The lists of a tour that hides just `whole` from now on. What single shots hide or show themselves stays. */
export const hidingOnly = (tour: FilmLists, whole: Paths): FilmLists => withWhole(tour, hide([], whole), NONE, true);

/** The lists of a tour that hides nothing, in no shot. */
export const hidingNothing = ({ shots }: FilmLists): FilmLists => ({ hides: undefined, shots: shots?.map((shot) => (hasOwn(shot) ? { ...shot, hides: undefined, shows: undefined } : shot)) });

/** The lists of a shot that hides nothing, in a tour that hides `whole`. */
export const showingAll = (whole: Paths = NONE): ShotLists => ({ hides: undefined, shows: kept(whole) });

/**
 * What a tour hides, `now`, once the `changes` of Kinora's to it are made there too, oldest first, or taken back with
 * `undone`. A part you hid or showed since stays as you left it. What is left of a sub-assembly that such a change
 * hid, once you showed a part of it, goes with it.
 */
export function hidesAfter(now: Paths | undefined, changes: readonly ChangedHides[], undone = false): string[] | undefined {
  const steps = undone ? changes.toReversed().map(({ before, after }) => ({ before: after, after: before })) : changes;
  return kept(
    steps.reduce<Paths>((list, { before, after }) => {
      const [was, is] = [new Set(before), new Set(after)];
      const gone = new Set([...was].filter((path) => !is.has(path)));
      return hide(list.filter((path) => !isUnder(gone, path)), [...is].filter((path) => !was.has(path)));
    }, now ?? NONE),
  );
}
