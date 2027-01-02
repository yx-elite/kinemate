import { z } from "zod";
import { ChangeState } from "./make-change.ts";
import { MakeState, MakeStory } from "./make-state.ts";

// The files of a design, in the module's `make` folder. One from before they had a `format` is read as the first.

/** Whether `data` is a file from before the files of a design had a `format`. */
const early = (data: unknown): data is object => typeof data === "object" && data !== null && typeof (data as { format?: unknown }).format !== "number";
const withFormat = (data: unknown) => (early(data) ? { ...data, format: 1 } : data);
const first = { format: z.literal(1) };

/** make.json: the plan, the chat and how far everything is. */
export const MakeFile = z.preprocess(withFormat, z.object({ ...first, ...MakeState.shape }));
export type MakeFile = z.infer<typeof MakeFile>;

/** made.json: what each finished part was made from: its key, and Kinora's program for a made one. */
export const MadeFile = z.preprocess((data) => (early(data) ? { format: 1, parts: data } : data), z.object({ ...first, parts: z.record(z.string(), z.object({ key: z.string(), code: z.string().optional() })) }));
export type MadeFile = z.infer<typeof MadeFile>;

/** story.json: how the machine came to be, to play again. */
export const StoryFile = z.preprocess(withFormat, z.object({ ...first, ...MakeStory.shape }));
export type StoryFile = z.infer<typeof StoryFile>;

/** change/change.json: the change Kinora plans to a machine a person gave. */
export const ChangeFile = z.preprocess(withFormat, z.object({ ...first, ...ChangeState.shape }));
export type ChangeFile = z.infer<typeof ChangeFile>;
