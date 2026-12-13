import type { LiveText } from "@kinemate/schema";
import { type Live, SAMPLE_RATE, startLive } from "@kinemate/speech";
import { KinemateError, loadSettings } from "@kinemate/workspace";
import { readSpeechKey } from "./speech";

/** A dictation ends by itself after this long without sound, such as when its page was closed. */
export const LIVE_TIMEOUT_MS = 60_000;
/** The longest dictation: 10 minutes of 4-byte samples. */
const MOST_BYTES = 10 * 60 * SAMPLE_RATE * 4;

type Session = {
  id: string;
  live: Live;
  bytes: number;
  timer?: ReturnType<typeof setTimeout>;
  /** The work so far, in order: a piece is heard only after the one before it. */
  line: Promise<unknown>;
};

/**
 * The one dictation going on. One at a time, because one person speaks into one microphone, and
 * the speech model works on one recording at a time anyway. Kept on globalThis, because Next.js
 * may load this file more than once.
 */
const STORE = Symbol.for("kinemate.speech-live");
function store(): { session: Session | null } {
  const global = globalThis as { [STORE]?: { session: Session | null } };
  return (global[STORE] ??= { session: null });
}

const ended = () => new KinemateError("NOT_FOUND", "This recording has ended. Speak again.");

/** Takes the dictation with this id out of the store, so nothing else reaches it. */
function take(id: string): Session {
  const { session } = store();
  if (session?.id !== id) throw ended();
  clearTimeout(session.timer);
  store().session = null;
  return session;
}

/** Throws a dictation away. Its work so far finishes first, so the model is free again. */
async function drop(session: Session) {
  await session.line.catch(() => undefined);
  await session.live.cancel();
}

/** (Re)starts the clock that ends a dictation nobody sends sound to any more. */
function wait(session: Session) {
  clearTimeout(session.timer);
  session.timer = setTimeout(() => void cancelLive(session.id).catch(() => undefined), LIVE_TIMEOUT_MS);
  session.timer.unref?.();
}

/** Starts a dictation with the chosen speech model. Starting one ends the one before. */
export async function startLiveSession(names: readonly string[]): Promise<{ id: string }> {
  const before = store().session;
  if (before) await drop(take(before.id));
  const { voice } = await loadSettings();
  if (!voice.on) throw new KinemateError("VOICE_OFF", "Voice input is off. Turn it on in Settings › Voice.");
  const live = await startLive({ voice, names, readKey: readSpeechKey });
  // Another start may have come in while this model loaded: the newest one wins.
  const other = store().session;
  if (other) await drop(take(other.id));
  const session: Session = { id: crypto.randomUUID(), live, bytes: 0, line: Promise.resolve() };
  store().session = session;
  wait(session);
  return { id: session.id };
}

/** Hears the next piece of a dictation, and says what is written so far. */
export function feedLive(id: string, samples: Float32Array): Promise<LiveText> {
  const { session } = store();
  if (session?.id !== id) throw ended();
  session.bytes += samples.byteLength;
  if (session.bytes > MOST_BYTES) {
    void drop(take(id));
    throw new KinemateError("TOO_LONG", "That recording is longer than 10 minutes. Say it in parts.");
  }
  wait(session);
  const heard = session.line.then(() => session.live.feed(samples));
  session.line = heard.catch(() => undefined);
  return heard;
}

/** Ends a dictation: writes down the rest, and returns all of it. */
export async function endLive(id: string): Promise<string> {
  const session = take(id);
  await session.line;
  return session.live.end();
}

/** Throws a dictation away. One that has already ended is fine. */
export async function cancelLive(id: string): Promise<void> {
  if (store().session?.id === id) await drop(take(id));
}
