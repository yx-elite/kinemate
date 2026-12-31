import type { ModuleSummary, MotionFile } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";

/** A cycle time, such as "70.7 s". */
export const seconds = (value: number) => t("when.seconds", { seconds: numberText(value, 1, { minimumFractionDigits: 1 }) });

/** Why a module has no machine to show: it has no STEP file, or its newest one, `revision`, isn't processed. */
export const missingText = (revision: string | null) => (revision ? t("machine.notProcessed", { revision }) : t("machine.noStepFile"));

/** The size of a machine along X, Y and Z, such as "1,740 × 1,750 × 2,171 mm". */
export const sizeText = (size: readonly number[]) => `${size.map((side) => numberText(side)).join(" × ")} mm`;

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

/** Whether the module has a motion that only a newer Kinemate can read, so nothing may say that it has none. */
export const hidesMotion = ({ newer }: Pick<ModuleSummary, "newer">): boolean => newer?.hidden.includes("motion") ?? false;

/** What a cell or a tip says of a module with no cycle to show. */
export const noMotionText = (module: Pick<ModuleSummary, "newer">): string => t(hidesMotion(module) ? "machine.motionHidden" : "machine.noMotion");
