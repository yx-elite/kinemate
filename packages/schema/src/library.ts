import { z } from "zod";

/** A file on the internet. Only over https, or from this computer itself, such as in a test. */
const FileUrl = z.url().refine((text) => {
  const url = new URL(text);
  return url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "127.0.0.1");
}, "Only https addresses are allowed.");

/** One name of a folder or a file inside a sample: it can't lead out of the sample's folder, and works on macOS and Windows. */
const NAME = String.raw`[A-Za-z0-9_][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*`;

/** One file of a sample: where it goes in the sample's folder, and where it comes from. */
export const LibraryFile = z.object({
  /** Its path in the sample's folder, with "/", such as "module/motion.json". */
  path: z.string().max(200).regex(new RegExp(`^${NAME}(?:/${NAME})*$`)),
  url: FileUrl,
  /** How many bytes come, and their SHA-256. */
  size: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** Set when it comes packed with gzip: how many bytes it has once unpacked. */
  unpacked: z.number().int().positive().optional(),
});
export type LibraryFile = z.infer<typeof LibraryFile>;

/** A name in each language it has. English is always there, for the languages it lacks. */
const LibraryName = z.object({ en: z.string().min(1).max(40) }).catchall(z.string().min(1).max(40));

/** A machine to learn Kinemate on, or to try things with. */
export const LibrarySample = z.object({
  kind: z.literal("sample"),
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  /** Goes up by one with each new edition, so a computer with an older one downloads it again. */
  edition: z.number().int().positive(),
  name: LibraryName,
  files: z.array(LibraryFile).min(1).max(200).refine((files) => new Set(files.map((file) => file.path.toLowerCase())).size === files.length, "Two files have the same path."),
});
export type LibrarySample = z.infer<typeof LibrarySample>;

/**
 * The list of what Kinemate offers to download, kept on the internet, so a new sample needs no new app. A thing this
 * app doesn't know is left out, such as a kind that came later.
 */
export const LibraryList = z.object({
  format: z.literal(1),
  items: z.array(z.unknown()).transform((items) => items.flatMap((item) => LibrarySample.safeParse(item).data ?? [])),
});
export type LibraryList = z.infer<typeof LibraryList>;

/** What the helper tells the screens about one sample. */
export const SampleState = z.object({
  id: z.string(),
  name: z.string(),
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
export const Samples = z.object({ samples: z.array(SampleState), offline: z.boolean() });
export type Samples = z.infer<typeof Samples>;
