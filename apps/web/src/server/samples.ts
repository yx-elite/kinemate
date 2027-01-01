import { downloadSample, editionHere, libraryList, openSample, removeSample, roomFor, sampleName, samplePicture } from "@kinemate/library";
import { type Guide, type LibraryList, type LibrarySample, type OpenedSample, type Samples, TAG_SORTS } from "@kinemate/schema";
import { languageOf, locale, say, told } from "@kinemate/words";
import { defaultFolder, DownloadError, KinemateError, saveSettings } from "@kinemate/workspace";
import { fileSize } from "@/lib/file-size";
import { VERSION } from "./about";
import { downloadsOf } from "./downloads";

const downloads = downloadsOf("sample");

/** The sample the guide runs on: the first one that says so. A list from before says it of none, and has that one first. */
const guidedOf = (items: LibrarySample[]) => items.find((item) => item.guide) ?? items[0];

/** A text of the list in the language of the app. */
const inLanguage = (text: { en: string } & Record<string, string>) => text[languageOf(locale())?.id ?? ""] ?? text.en;

/** The tags of a sample, by name. One the list has no name for is left out. */
const tagsOf = ({ tags }: LibrarySample, names: LibraryList["tags"]) =>
  TAG_SORTS.flatMap((sort) =>
    [tags?.[sort] ?? []].flat().flatMap((id) => {
      const tag = names?.[sort].find((one) => one.id === id);
      return tag ? [{ sort, id, name: inLanguage(tag.name) }] : [];
    }),
  );

/** Which pictures a sample has, the light and the dark one, for their address. */
const pictureStamp = ({ picture }: LibrarySample) => picture && `${picture.light.sha256.slice(0, 12)}${picture.dark.sha256.slice(0, 12)}`;

/** The samples there are, and how far each download is. The page asks again and again while one goes on. */
export async function sampleStates(): Promise<Samples> {
  const list = await libraryList(VERSION);
  const items = list?.items ?? [];
  const guided = guidedOf(items);
  const samples = items.map(async (sample) => {
    const problem = downloads.problem(sample.id);
    // One newer than the list says is here too: the list from before came back.
    const newest = (await editionHere(sample.id)) ?? 0;
    const { id, edition, model, author, licence, parts, motions, designs, zip } = sample;
    return {
      ...{ id, edition, model, author, licence, parts, motions, designs, here: newest >= edition },
      name: sampleName(sample),
      about: sample.about && inLanguage(sample.about),
      tags: tagsOf(sample, list?.tags),
      guide: sample === guided,
      picture: pictureStamp(sample),
      size: zip.size,
      unpacked: zip.unpacked,
      update: newest > 0 && newest < edition,
      done: downloads.done(id),
      ...(problem && { problem: told(problem) }),
    };
  });
  return { samples: await Promise.all(samples), offline: list === null };
}

async function sampleOf(id: string): Promise<LibrarySample> {
  const sample = (await libraryList(VERSION))?.items.find((item) => item.id === id);
  if (!sample) throw new KinemateError("NOT_FOUND", say("errors.sampleNotFound"));
  return sample;
}

/** The picture of a sample, for a light or a dark page, and whether it is the one `stamp` names. This computer fetches it, never the page. */
export async function pictureOf(id: string, theme: "light" | "dark", stamp: string) {
  const sample = await sampleOf(id);
  const picture = await samplePicture(sample, theme).catch(() => null);
  return picture && { picture, same: pictureStamp(sample) === stamp };
}

/** Starts downloading a sample, and comes back at once. Starting one that already downloads changes nothing. */
export async function startSample(id: string): Promise<void> {
  const sample = await sampleOf(id);
  const noRoom = async () => {
    const { needs, free } = await roomFor(sample);
    return new DownloadError(say("errors.download.noRoom", { needs: fileSize(needs), free: fileSize(free) }));
  };
  downloads.start(id, async (options) => {
    if (!(await roomFor(sample)).enough) throw await noRoom();
    await downloadSample(sample, options).catch(async (error: unknown) => {
      // The disk filled up meanwhile.
      throw (error as NodeJS.ErrnoException).code === "ENOSPC" ? await noRoom() : error;
    });
  });
}

/** Cancels a sample's download. */
export const cancelSample = (id: string) => downloads.cancel(id);

/** Deletes a sample's download. Every workspace made from it stays. */
export async function removeDownload(id: string): Promise<void> {
  await removeSample(await sampleOf(id));
}

/** Makes a new workspace from a downloaded sample, in `parent` or else the folder new workspaces go in. On the sample the guide is written for, the guide starts. */
export async function openSampleIn(id: string, parent?: string): Promise<OpenedSample> {
  const sample = await sampleOf(id);
  // While a newer edition waits, the one that is here opens.
  const edition = (await editionHere(id)) ?? sample.edition;
  const opened = await openSample({ ...sample, edition }, parent || (await defaultFolder()));
  if (guidedOf((await libraryList(VERSION))?.items ?? [])?.id !== id) return opened;
  const guide: Guide = { workspaceId: opened.workspaceId, moduleId: opened.moduleId, sample: id, done: [], hidden: false };
  await saveSettings({ guide });
  return { ...opened, guide };
}
