import { ImportResult } from "@kinemate/schema";
import { api } from "./api";
import { moduleApi } from "./hrefs";
import { windowId } from "./window-id";

/** Whether a file is a STEP file by its name. The helper looks inside it too. */
export const isStepFile = (name: string) => /\.(step|stp)$/i.test(name);

/** What a file that isn't a STEP file gets as an answer. */
export const NOT_STEP = "That isn't a STEP file. Choose a .step or .stp file.";

/** The longest name taken from a file: a folder gets it too. */
const NAME_MAX = 60;

/** "Line_4 conveyor.step" gives "Line 4 conveyor". Signs a folder can't have become spaces. */
export const nameFromFile = (file: string) =>
  file
    .replace(/\.(step|stp)$/i, "")
    .replace(/[_<>:"/\\|?*.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);

/** Sends a STEP file to the module as its next revision, for this window, which must build. `onProgress` hears how much has gone, from 0 to 1. */
export function importStep(workspaceId: string, moduleId: string, file: File, options: { onProgress: (sent: number) => void; signal: AbortSignal }) {
  const query = new URLSearchParams({ window: windowId(), name: file.name });
  return api.upload(`${moduleApi(workspaceId, moduleId, "revisions")}?${query}`, ImportResult, file, options);
}
