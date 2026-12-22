/** Gives the path of a part, or the name of something else, its short stand-in. */
export type Rename = (path: string) => string;

/**
 * Stand-ins for names, so a shared file carries none of the engineer's: customers' drawing numbers
 * and suppliers often stand in them. Each name along a path becomes a short number after `prefix`,
 * the same one wherever the name stands. So a path inside a sub-assembly stays inside it, and
 * everything that finds parts by their path still works. The model and the playback must share one
 * renamer.
 */
export function createRenamer(prefix = ""): Rename {
  const known = new Map<string, string>();
  const short = (name: string) => {
    let found = known.get(name);
    if (found === undefined) known.set(name, (found = prefix + known.size.toString(36)));
    return found;
  };
  return (path) => path.split("/").map(short).join("/");
}
