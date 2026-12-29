import { downloadSample, libraryList, openSample, sampleHere, sampleName, sampleSize } from "@kinemate/library";
import type { Guide, LibrarySample, Samples } from "@kinemate/schema";
import { say, told } from "@kinemate/words";
import { defaultFolder, KinemateError, saveSettings } from "@kinemate/workspace";
import { downloadsOf } from "./downloads";

const downloads = downloadsOf("sample");

/** The samples there are, and how far each download is. The page asks again and again while one goes on. */
export async function sampleStates(): Promise<Samples> {
  const list = await libraryList();
  const samples = (list?.items ?? []).map(async (sample) => {
    const problem = downloads.problem(sample.id);
    return { id: sample.id, name: sampleName(sample), size: sampleSize(sample), here: await sampleHere(sample), done: downloads.done(sample.id), ...(problem && { problem: told(problem) }) };
  });
  return { samples: await Promise.all(samples), offline: list === null };
}

async function sampleOf(id: string): Promise<LibrarySample> {
  const sample = (await libraryList())?.items.find((item) => item.id === id);
  if (!sample) throw new KinemateError("NOT_FOUND", say("errors.sampleNotFound"));
  return sample;
}

/** Starts downloading a sample, and comes back at once. Starting one that already downloads changes nothing. */
export async function startSample(id: string): Promise<void> {
  const sample = await sampleOf(id);
  downloads.start(id, (options) => downloadSample(sample, options));
}

/** Cancels a sample's download. */
export const cancelSample = (id: string) => downloads.cancel(id);

/** Makes a new workspace from a downloaded sample, in `parent` or else the folder new workspaces go in, and starts the guide on it. */
export async function openGuideOn(id: string, parent?: string): Promise<Guide> {
  const opened = await openSample(await sampleOf(id), parent || (await defaultFolder()));
  const guide: Guide = { ...opened, sample: id, done: [], hidden: false };
  await saveSettings({ guide });
  return guide;
}
