import type { TourShot } from "./look.ts";

/** The sub-assemblies `path` sits in, from the nearest up. */
export function above(path: string): string[] {
  const found: string[] = [];
  for (let at = path.lastIndexOf("/"); at > 0; at = path.lastIndexOf("/", at - 1)) found.push(path.slice(0, at));
  return found;
}

/** Whether `path` is one of `paths`, or sits in a sub-assembly that is. */
export const isUnder = (paths: ReadonlySet<string>, path: string) => paths.has(path) || above(path).some((parent) => paths.has(parent));

/** Says of a path whether something of it is among `paths`: it is one of them, sits in one, or holds one. */
export function touchedBy(paths: readonly string[] = []): (path: string) => boolean {
  const [own, holding] = [new Set(paths), new Set(paths.flatMap(above))];
  return (path) => isUnder(own, path) || holding.has(path);
}

/**
 * What a film leaves out at one moment: the parts at `hides`, but not those at `shows`. A sub-assembly among
 * them stands for every part inside it, and where one lies inside another the nearest to a part decides: so a
 * film can hide a frame and show one door of it.
 */
export type FilmHiding = { hides: readonly string[]; shows: readonly string[] };

/**
 * What the film of `tour` leaves out while `shot` is on screen: what the whole tour hides, but for the
 * parts the shot says something else about. Every film asks this one: Camera view, Play tour, a shot's picture and
 * a video. With no shot, it is what the whole tour hides. `fasteners` are those that hide as a group, by
 * a switch that is no tour's own, so no shot brings one of them back.
 */
export function filmHides(tour: { hides?: readonly string[] }, shot?: Pick<TourShot, "hides" | "shows">, fasteners: readonly string[] = []): FilmHiding {
  const { hides = [], shows = [] } = shot ?? {};
  const own = new Set([...hides, ...shows]);
  const group = new Set(fasteners);
  return { hides: [...(tour.hides ?? []).filter((path) => !isUnder(own, path)), ...hides, ...fasteners], shows: shows.filter((path) => !group.has(path)) };
}

/** Says of a part or sub-assembly, by its path, whether a film leaves it out. */
export function hiddenBy({ hides, shows }: FilmHiding): (path: string) => boolean {
  const [hiding, showing] = [new Set(hides), new Set(shows)];
  return (path) => {
    const nearest = [path, ...above(path)].find((at) => hiding.has(at) || showing.has(at));
    return nearest !== undefined && !showing.has(nearest);
  };
}
