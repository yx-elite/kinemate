import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { ChatHead, ProposalFile, UsageLine } from "./ai-run.ts";
import { JobFile, ModelFile, PartsFile, TreeFile } from "./cache.ts";
import { HeartbeatFile, LockFile } from "./lock.ts";
import { SavedMotion } from "./cycles.ts";
import { LookFile } from "./look.ts";
import { ModuleFile } from "./module.ts";
import { ChangeFile, MadeFile, MakeFile, StoryFile } from "./make-files.ts";
import { PlacementFile } from "./placement.ts";
import { RevisionFile } from "./revision.ts";
import { AppSettings } from "./settings.ts";
import { CurrentFile, HistoryFile, NoteFile, VersionFile } from "./version.ts";
import { WorkspaceFile } from "./workspace.ts";

// A stored copy of the shape of every file Kinemate saves, one for each `format` it ever had. A file on a
// disk outlives the Kinemate that wrote it, and a teammate may read it with an older one, so a shape must
// never change while its `format` stays. See "Raise a format" in docs/workspace-files.md.

/** The files of a workspace. Teammates read them, each with the Kinemate on their own computer. */
export const TEAM_FILES = { WorkspaceFile, ModuleFile, LockFile, HeartbeatFile, RevisionFile, VersionFile, NoteFile, CurrentFile, HistoryFile, MotionFile: SavedMotion, LookFile, PlacementFile, ProposalFile, TreeFile, PartsFile, ModelFile, JobFile, MakeFile, MadeFile, StoryFile, ChangeFile };

/** The files next to settings.json. Only this computer reads them. */
export const OWN_FILES = { AppSettings, ChatHead, UsageLine };

/** Where the stored copies live. `pnpm --filter @kinemate/schema shapes` adds to them; nobody edits them. */
export const SHAPES_FOLDER = path.join(import.meta.dirname, "..", "shapes");

type Node = Record<string, unknown>;

/**
 * The shapes a file is saved in, by their `format`: none for a shape that has none, and one for each format a file is
 * still written in, such as motion.json with one cycle and with several. A `z.preprocess` first puts an older file into its shape.
 */
export function formatsOf(shape: unknown): Map<number, z.ZodObject> {
  const saved = shape instanceof z.ZodPipe ? shape.out : shape;
  if (saved instanceof z.ZodDiscriminatedUnion && saved.def.discriminator === "format") return new Map(saved.options.flatMap((option) => [...formatsOf(option)]));
  const format = saved instanceof z.ZodObject ? (saved.shape.format as unknown) : undefined;
  return new Map(format instanceof z.ZodLiteral && typeof format.value === "number" ? [[format.value, saved as z.ZodObject]] : []);
}

/**
 * The stored copy each shape must have, by its file name. A team file is kept as it is written, because an
 * older Kinemate gets just that. One of this computer is kept as it is read, so a field with a default
 * shows as one a file may leave out. A default itself is no part of the shape: it is left out.
 */
export function savedShapes(): Record<string, { own: boolean; shape: Node }> {
  const each = (files: Record<string, z.ZodType>, own: boolean) =>
    Object.entries(files).flatMap(([name, file]) =>
      [...formatsOf(file)].map(([format, saved]) => {
        const shape = z.toJSONSchema(saved, { io: own ? "input" : "output", override: ({ jsonSchema }) => void delete jsonSchema.default });
        return [`${name}.format-${format}.json`, { own, shape: shape as Node }] as const;
      }),
    );
  return Object.fromEntries([...each(TEAM_FILES, false), ...each(OWN_FILES, true)]);
}

const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && !Array.isArray(value);

/** Whether `now` is `before` with nothing but new fields a file may leave out, at any depth. */
function onlyAdds(before: unknown, now: unknown): boolean {
  if (!isNode(before) || !isNode(now)) return isDeepStrictEqual(before, now);
  const { properties: had, ...rest } = before;
  const { properties: has, ...others } = now;
  const fields = isNode(had) && isNode(has) ? Object.entries(had).every(([field, shape]) => field in has && onlyAdds(shape, has[field])) : isDeepStrictEqual(had, has);
  return fields && Object.keys({ ...rest, ...others }).every((key) => onlyAdds(rest[key], others[key]));
}

/**
 * Whether the stored copy `before` may be written again as `now` with the same `format`. Never for a team file.
 * On this computer a new field may be left out: only someone who goes back to an older Kinemate loses it, and
 * nothing it shows is wrong. A new value or a wider limit is no such change: it makes the older one refuse the whole file.
 */
export const mayStay = (own: boolean, before: Node, now: Node): boolean => own && onlyAdds(before, now);
