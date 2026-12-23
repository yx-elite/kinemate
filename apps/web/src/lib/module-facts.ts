import type { ModuleCard, MotionFile } from "@kinemate/schema";

const NUMBER = new Intl.NumberFormat("en-US");
/** A count with its thousands apart, such as "9,292". The same in the helper's first HTML and in the browser. */
export const count = (value: number) => NUMBER.format(Math.round(value));

/** "1 module", "20 modules". */
export const countOf = (value: number, one: string) => `${count(value)} ${one}${value === 1 ? "" : "s"}`;

/** A cycle time, such as "70.7 s". */
export const seconds = (value: number) => `${value.toFixed(1)} s`;

/** Why a module has no machine to show: it has no STEP file, or its newest one, `revision`, isn't processed. */
export const missingText = (revision: string | null) => (revision ? `${revision} isn't processed yet` : "No STEP file yet");

/** What a machine is, in one short line, such as "748 parts · 70.7 s". */
export function factsLine({ revision, parts, cycle }: Pick<ModuleCard, "revision" | "parts" | "cycle">): string {
  if (!revision || parts === null) return missingText(revision);
  return `${countOf(parts, "part")} · ${cycle === null ? "No motion yet" : seconds(cycle)}`;
}

/** The size of a machine along X, Y and Z, such as "1,740 × 1,750 × 2,171 mm". */
export const sizeText = (size: readonly number[]) => `${size.map(count).join(" × ")} mm`;

/** How many things of a machine move by themselves. What it carries only rides along. */
export const moversOf = ({ belts, groups }: Pick<MotionFile, "belts" | "groups">) => belts.length + groups.filter((group) => group.kind !== "carried").length;

/** A folder's own name, the last of its path on any system. A drive has only its path. */
export const folderName = (folder: string) => folder.split(/[\\/]/).filter(Boolean).at(-1) ?? folder;

/**
 * A module's folder: its whole `path`, and the two halves to show, written the way its workspace's path is. `end` is the
 * part that says which module it is, so a long path is cut in `start`. `folder` is where the workspace is, written for people.
 */
export function moduleFolder(workspace: { path: string; folder?: string }, moduleId: string): { path: string; start: string; end: string } {
  const sep = workspace.path.includes("\\") ? "\\" : "/";
  const root = workspace.path.replace(/[\\/]+$/, "");
  const end = [sep, "modules", sep, moduleId].join("");
  const name = root.slice(root.lastIndexOf(sep) + 1);
  return { path: `${root}${end}`, start: workspace.folder === undefined ? root : `${workspace.folder.replace(/[\\/]+$/, "")}${sep}${name}`, end };
}
