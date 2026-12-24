/** How many folders at the end of a long path say where it is. */
const KEPT = 2;

/** "~/orca/workspaces/kinemate/cells" gives "~/…/kinemate/cells": where it starts and its last two folders. A short path stays whole. */
export function shortPath(path: string): string {
  const separator = path.includes("\\") ? "\\" : "/";
  const [start, ...folders] = path.replace(/[\\/]+$/, "").split(separator);
  // A share on the network starts with two separators: "\\\\server".
  const from = start === "" && folders[0] === "" ? `${separator}${separator}${folders.splice(0, 2)[1]}` : start === "" ? "" : start;
  return folders.length <= KEPT + 1 ? path : [from, "…", ...folders.slice(-KEPT)].join(separator);
}
