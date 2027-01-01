import { z } from "zod";
import { Guide } from "./settings.ts";

/** A file on the internet. Only over https, or from this computer itself, such as in a test. */
const FileUrl = z.url().refine((text) => {
  const url = new URL(text);
  return url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "127.0.0.1");
}, "Only https addresses are allowed.");

/** One name of a folder or a file inside a sample: it can't lead out of the sample's folder, and works on macOS and Windows. */
const NAME = String.raw`[A-Za-z0-9_][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*`;

/** Where a file goes in a sample's folder, with "/", such as "module/motion.json". */
export const SamplePath = z.string().max(200).regex(new RegExp(`^${NAME}(?:/${NAME})*$`));

/** The one zip file a sample comes in. */
const SampleZip = z.object({
  url: FileUrl,
  /** How many bytes come, and their SHA-256. */
  size: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** How many bytes its files have together once unpacked, so a wrong one can't fill the disk. */
  unpacked: z.number().int().positive(),
});

/** A name in each language it has. English is always there, for the languages it lacks. */
const LibraryName = z.object({ en: z.string().min(1).max(40) }).catchall(z.string().min(1).max(40));

/** One short line about a thing of the list, in each language it has, as `LibraryName`. */
const LibraryLine = z.object({ en: z.string().min(1).max(80) }).catchall(z.string().min(1).max(80));

/** One small file, such as a picture. */
const SmallFile = z.object({ url: FileUrl, size: z.number().int().positive().max(2_000_000), sha256: z.string().regex(/^[0-9a-f]{64}$/) });

const TagId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(40);
/** The three sorts of tags, in the order they are shown: what it is, what it does, and what moves in it. */
export const TAG_SORTS = ["kind", "job", "has"] as const;
/** A tag's id and its name. The names stand in the list, so a new tag needs no new app. */
const LibraryTag = z.object({ id: TagId, name: LibraryName });
const LibraryTags = z.object({ kind: z.array(LibraryTag), job: z.array(LibraryTag), has: z.array(LibraryTag) });

/** A machine to learn Kinemate on, or to try things with. */
export const LibrarySample = z.object({
  /** A "machine" is a sample with a file 0.1.0 can't open, such as a motion.json with several cycles: that one knows only "sample", so it leaves it out. */
  kind: z.enum(["sample", "machine"]),
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  /** Goes up by one with each new edition, so a computer with an older one downloads it again. */
  edition: z.number().int().positive(),
  name: LibraryName,
  zip: SampleZip,
  // What came after 0.1.0, which reads the list without these. One that is missing or wrong is left out, and the machine stays.
  /** Its type number, such as "RA-800". */
  model: z.string().min(1).max(40).optional().catch(undefined),
  /** What it does, such as "Puts a pressure regulator together every 4.5 s". */
  about: LibraryLine.optional().catch(undefined),
  author: z.string().min(1).max(80).optional().catch(undefined),
  /** By its short name in the SPDX list, such as "CC-BY-4.0". */
  licence: z.string().regex(/^[A-Za-z0-9.+-]{1,40}$/).optional().catch(undefined),
  parts: z.number().int().positive().optional().catch(undefined),
  /** How many cycles it has, such as a normal and a reject cycle. Left out, it has no motion. */
  motions: z.number().int().positive().optional().catch(undefined),
  /** It has a recorded run, and the getting-started guide is written for it. */
  guide: z.boolean().optional().catch(undefined),
  /** How many STEP files of it there are to compare. */
  designs: z.number().int().positive().optional().catch(undefined),
  /** One kind, up to two jobs and up to three things that move, by the ids of the list's `tags`. An id that isn't there is not shown. */
  tags: z.object({ kind: TagId, job: z.array(TagId).max(2), has: z.array(TagId).max(3) }).optional().catch(undefined),
  /** Its picture, 16 to 10, on a light page and on a dark one. */
  picture: z.object({ light: SmallFile, dark: SmallFile }).optional().catch(undefined),
});
export type LibrarySample = z.infer<typeof LibrarySample>;

/**
 * The list of what Kinemate offers to download, kept on the internet, so a new sample needs no new app. A thing this
 * app doesn't know is left out, such as a kind that came later.
 */
export const LibraryList = z.object({
  format: z.literal(1),
  /** The names of the tags. 0.1.0 reads the list without them. */
  tags: LibraryTags.optional().catch(undefined),
  items: z.array(z.unknown()).transform((items) => items.flatMap((item) => LibrarySample.safeParse(item).data ?? [])),
});
export type LibraryList = z.infer<typeof LibraryList>;

/** What the helper tells the screens about one sample. */
export const SampleState = z.object({
  id: z.string(),
  name: z.string(),
  edition: z.number(),
  model: z.string().optional(),
  about: z.string().optional(),
  author: z.string().optional(),
  licence: z.string().optional(),
  parts: z.number().optional(),
  motions: z.number().optional(),
  designs: z.number().optional(),
  /** Those with a name, in the language of the app. */
  tags: z.array(z.object({ sort: z.enum(TAG_SORTS), id: z.string(), name: z.string() })),
  /** The guide runs on it. The others open with their motion. */
  guide: z.boolean(),
  /** The list has a picture of it: what it is of, for its address. */
  picture: z.string().optional(),
  /** How many bytes it takes on the disk. */
  unpacked: z.number(),
  /** An older edition of it is on this computer, and this one is not. */
  update: z.boolean(),
  /** How many bytes there are to download. */
  size: z.number(),
  /** It is on this computer, whole. */
  here: z.boolean(),
  /** How many bytes came so far, while it downloads. */
  done: z.number().nullable(),
  /** Why the last download failed, until the next one starts. */
  problem: z.string().optional(),
});
export type SampleState = z.infer<typeof SampleState>;

/** The samples. `offline` says that the list couldn't be read, and this computer has none from before. */
export const Samples = z.object({
  samples: z.array(SampleState),
  offline: z.boolean(),
});
export type Samples = z.infer<typeof Samples>;

/** A workspace made from a sample, and the guide on it when the sample has one. `motion`: it has a motion to play. */
export const OpenedSample = z.object({ workspaceId: z.string(), moduleId: z.string(), motion: z.boolean(), guide: Guide.optional() });
export type OpenedSample = z.infer<typeof OpenedSample>;
