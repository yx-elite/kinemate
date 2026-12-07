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
  /** Who had the lock before a takeover. Null when the lock was free, or nobody could read who had it. */
  takenOverFrom: Person.nullable(),
});
export type LockFile = z.infer<typeof LockFile>;

/**
 * A lock.json that stays unreadable, such as one left empty by a crash: someone holds the lock, but
 * nobody can tell who. Its token is always the same, so it is ended and taken over like any lock.
 */
export const BrokenLock = z.object({ token: z.literal("broken") });
export type BrokenLock = z.infer<typeof BrokenLock>;

/**
 * Whoever ends a lock first makes a claim on it with a number, and only one person can make each
 * number. A taker may make the next number only once the last claim stood still for the stale limit.
 */
const Claim = z.number().int().nonnegative();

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
  /**
   * The lock names you on this computer, but this Kinemate doesn't hold it. Until `staleAt` (ms, this
   * computer's clock) it waits for a beat, in case another Kinemate of yours still runs.
   */
  z.object({ kind: z.literal("mine-checking"), lock: LockFile, staleAt: z.number() }),
  /**
   * The lock names you on this computer, nothing beats, and nobody has claimed it: your last session
   * ended without letting go, such as in a crash. You may take it back without the stale wait.
   */
  z.object({ kind: z.literal("mine-stopped"), lock: LockFile, claim: z.literal(0) }),
  /** Someone else is building, and their heartbeat is moving. */
  z.object({ kind: z.literal("theirs-alive"), lock: LockFile }),
  /**
   * Someone else holds it, and neither their heartbeat nor a claim on it has moved lately. At `staleAt`
   * (ms, this computer's clock) it turns stale.
   */
  z.object({ kind: z.literal("theirs-checking"), lock: LockFile, staleAt: z.number() }),
  /** Their heartbeat and claims stood still for the whole stale limit. You may take over. */
  z.object({ kind: z.literal("theirs-stale"), lock: LockFile, claim: Claim }),
  /** lock.json can't be read, so someone unknown holds it. At `staleAt` it turns stale. */
  z.object({ kind: z.literal("unknown-checking"), lock: BrokenLock, staleAt: z.number() }),
  /** lock.json stayed unreadable for the whole stale limit. You may take over. */
  z.object({ kind: z.literal("unknown-stale"), lock: BrokenLock, claim: Claim }),
]);
export type LockState = z.infer<typeof LockState>;

/** A lock its builder left, which you may take over: theirs gone stale, or your own from a session that stopped. */
export type LeftLock = Extract<LockState, { kind: "theirs-stale" | "unknown-stale" | "mine-stopped" }>;
