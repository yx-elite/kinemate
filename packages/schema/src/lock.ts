import { z } from "zod";
import { Person } from "./person.ts";

/**
 * <workspace>/modules/<module>/lock.json: who is building this module. Written once, when someone
 * takes the lock, and never changed after that. The heartbeat lives in its own file.
 */
export const LockFile = z.object({
  format: z.literal(1),
  /** New each time someone takes the lock, so "still mine" never mixes up two of your own locks. */
  token: z.uuid(),
  builder: Person,
  /** When building started, on the builder's clock. Only for people to read, never to judge staleness. */
  since: z.iso.datetime(),
  /** Who had the lock before a takeover. Null when the lock was free. */
  takenOverFrom: Person.nullable(),
});
export type LockFile = z.infer<typeof LockFile>;

/**
 * <module>/lock-beats/<token>.json: the builder rewrites it with the next number every few seconds.
 * It has no time in it: others judge it by whether it changes while they watch, on their own clock.
 */
export const HeartbeatFile = z.object({ format: z.literal(1), beat: z.number().int().nonnegative() });
export type HeartbeatFile = z.infer<typeof HeartbeatFile>;

/** The lock as one person sees it. Only the `theirs-*` states depend on how long that person has watched. */
export const LockState = z.discriminatedUnion("kind", [
  /** Nobody is building. */
  z.object({ kind: z.literal("free") }),
  /** You are the builder. */
  z.object({ kind: z.literal("mine"), lock: LockFile }),
  /** Someone else is building, and their heartbeat is moving. */
  z.object({ kind: z.literal("theirs-alive"), lock: LockFile }),
  /** Someone else holds it, and their heartbeat hasn't moved lately. At `staleAt` (ms, this computer's clock) it turns stale. */
  z.object({ kind: z.literal("theirs-checking"), lock: LockFile, staleAt: z.number() }),
  /** Their heartbeat stopped for the whole stale limit. You may take over. */
  z.object({ kind: z.literal("theirs-stale"), lock: LockFile }),
]);
export type LockState = z.infer<typeof LockState>;
