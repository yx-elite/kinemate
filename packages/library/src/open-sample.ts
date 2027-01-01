import { constants } from "node:fs";
import { access, cp, rm } from "node:fs/promises";
import path from "node:path";
import { type LibrarySample, nameEnding, Recording } from "@kinemate/schema";
import { languageOf, locale } from "@kinemate/words";
import { addModule, createWorkspace, forgetDeleted, modulePaths, readJson, WorkspaceExistsError } from "@kinemate/workspace";
import { folderHere, sampleFolder } from "./samples.ts";

/** How often another name is tried, such as "Palletizing cell 2", while there is a folder of that name. */
const MOST_COPIES = 200;

/** A sample's name in the language of the app. */
export const sampleName = ({ name }: LibrarySample) => name[languageOf(locale())?.id ?? ""] ?? name.en;

async function newWorkspace(parent: string, name: string) {
  for (let copy = 1; ; copy++) {
    try {
      return await createWorkspace(parent, copy === 1 ? name : nameEnding(name, `${copy}`));
    } catch (error) {
      if (!(error instanceof WorkspaceExistsError) || copy === MOST_COPIES) throw error;
    }
  }
}

/**
 * Makes a workspace in the folder `parent` with a copy of a downloaded sample as its module. The download stays as it
 * was, so you can start again from it, also with no internet. When it can't be copied whole, nothing of it stays.
 * `motion`: it came with a motion. The list may be of another edition, so the copy says it.
 */
export async function openSample(sample: LibrarySample, parent: string): Promise<{ workspaceId: string; moduleId: string; motion: boolean }> {
  const name = sampleName(sample);
  const workspace = await newWorkspace(parent, name);
  try {
    const { id: moduleId } = await addModule(workspace.path, name);
    // A disk that can shares the bytes of the two copies until one changes.
    const paths = modulePaths(workspace.path, moduleId);
    await cp(path.join(sampleFolder(sample), "module"), paths.root, { recursive: true, mode: constants.COPYFILE_FICLONE });
    const motion = await access(paths.motion).then(() => true, () => false);
    return { workspaceId: workspace.id, moduleId, motion };
  } catch (error) {
    await rm(workspace.path, { recursive: true, force: true }).catch(() => {});
    await forgetDeleted(workspace.id).catch(() => {});
    throw error;
  }
}

/** The recorded run of sample `id`, when it is on this computer and is about the STEP file with this SHA-256. */
export async function recordingOf(id: string, sha256: string): Promise<Recording | undefined> {
  const folder = await folderHere(id);
  const recording = folder && (await readJson(path.join(folder, "recording.json"), Recording).catch(() => null));
  return recording && recording.sha256 === sha256 ? recording : undefined;
}
