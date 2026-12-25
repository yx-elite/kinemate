import type { LiveText } from "@kinemate/schema";
import type { TranscribeModel } from "transcribe-cpp";
import { say, sentences } from "@kinemate/words";
import type { SpeechModel } from "./catalog.ts";
import { type EngineOptions, loadModel, loadVad, onEngine, optionsFor, transcribeLocal } from "./engine.ts";
import { SpeechError } from "./errors.ts";
import { chosenLocalModel, fakeHeard, type Hearing, isCloud, polish, transcribeWithCloud, wordsFor } from "./transcribe.ts";
import { SAMPLE_RATE } from "./wav.ts";

/** A dictation going on: the page sends the sound piece by piece, and words come back as they are ready. */
export type Live = {
  /** Hears the next piece of the recording, and says what is written so far. */
  feed: (samples: Float32Array) => Promise<LiveText>;
  /** The recording ended: writes down the rest, and returns all of it. */
  end: () => Promise<string>;
  /** Throws the recording away. */
  cancel: () => Promise<void>;
};

const NOTHING_YET: LiveText = { committed: "", tentative: "" };

/** A frame at least this sure starts speech. */
const SPEECH = 0.5;
/** While you speak, a frame less sure than this is quiet. */
const QUIET = 0.35;
/** This much quiet ends a phrase. */
const PAUSE_S = 0.25;
/** Sound kept from before a phrase starts, so its first sound isn't cut. */
const BEFORE_S = 0.3;
/** A phrase is written down after this long even if you don't pause. */
const LONGEST_S = 30;
/** Less speech than this in a phrase is a click or a breath: models make up words for it, so it is left out. */
const SHORTEST_S = 0.2;

/** The pieces of a recording, glued together only once, at the end. */
function recording() {
  const chunks: Float32Array[] = [];
  return {
    push: (samples: Float32Array) => void chunks.push(samples),
    all: () => {
      const all = new Float32Array(chunks.reduce((length, chunk) => length + chunk.length, 0));
      chunks.reduce((at, chunk) => (all.set(chunk, at), at + chunk.length), 0);
      return all;
    },
  };
}

/** The stand-in: each piece "hears" one more word of KINEMATE_SPEECH_FAKE, the last one not yet sure. */
function fakeLive(text: string, { voice }: Hearing): Live {
  const words = text.split(/\s+/);
  let fed = 0;
  return {
    feed: async () => {
      fed += 1;
      const shown = words.slice(0, fed);
      return { committed: polish(shown.slice(0, -1).join(" "), voice, false), tentative: shown.at(-1) ?? "" };
    },
    end: async () => polish(text, voice, false),
    cancel: async () => undefined,
  };
}

/** Everything is written down at the end, at once: for cloud services, and when pauses can't be found. */
function atTheEnd(write: (samples: Float32Array) => Promise<string>): Live {
  const sound = recording();
  return {
    feed: async (samples) => {
      sound.push(samples);
      return NOTHING_YET;
    },
    end: () => write(sound.all()),
    cancel: async () => undefined,
  };
}

/** A model that writes down as you speak: each piece goes in, and the words so far come out. */
async function streamed(model: SpeechModel, engine: TranscribeModel, options: EngineOptions, { voice }: Hearing): Promise<Live> {
  const chosen = optionsFor(engine, options);
  const cleaned = chosen.transcriptStyle === "clean";
  const ready = (text: string) => polish(text.trim(), voice, cleaned, model.englishOnly ? "en" : undefined);
  const session = engine.createSession();
  const stream = await session.stream({ ...chosen, commitPolicy: "stable_prefix", ...(model.live && { family: { kind: "parakeet_buffered", ...model.live } }) });
  const close = () => {
    stream.reset();
    session.dispose();
  };
  return {
    feed: (samples) =>
      onEngine(async () => {
        await stream.feed(samples);
        const { committed, tentative } = stream.text;
        return { committed: ready(committed), tentative: ready(tentative) };
      }),
    end: () =>
      onEngine(async () => {
        try {
          await stream.finalize();
          const { committed, tentative } = stream.text;
          return ready(`${committed} ${tentative}`);
        } finally {
          close();
        }
      }),
    cancel: () => onEngine(async () => close()),
  };
}

/** The sound since the current phrase started. Older sound is let go of, so it never grows past one phrase. */
function phraseSound() {
  let sound = new Float32Array(0);
  /** The place of `sound[0]` in the whole recording. */
  let first = 0;
  return {
    push: (samples: Float32Array) => {
      const longer = new Float32Array(sound.length + samples.length);
      longer.set(sound);
      longer.set(samples, sound.length);
      sound = longer;
    },
    between: (from: number, to: number) => sound.slice(from - first, to - first),
    end: () => first + sound.length,
    dropBefore: (at: number) => {
      sound = sound.slice(at - first);
      first = at;
    },
  };
}

/**
 * A model that writes down a whole recording: the pause finder cuts the sound into phrases at your
 * short pauses, and each phrase is written down as soon as it ends.
 */
function byPhrase(model: SpeechModel, vad: TranscribeModel, options: EngineOptions, { voice }: Hearing): Live {
  const finder = vad.createVadSession();
  const frame = vad.vadInfo.frameSamples;
  const pauseFrames = Math.round((PAUSE_S * SAMPLE_RATE) / frame);
  const sound = phraseSound();
  const phrases: string[] = [];
  const shortest = Math.round((SHORTEST_S * SAMPLE_RATE) / frame);
  /** Where the current phrase starts, in samples of the whole recording. */
  let start = 0;
  let speaking = false;
  let quiet = 0;
  /** How many frames of speech the current phrase has so far. */
  let spoken = 0;

  const write = async ({ to, speech }: { to: number; speech: number }) => {
    if (speech >= shortest) {
      const { text, cleaned, heardIn } = await transcribeLocal(model, sound.between(start, to), options);
      const written = polish(text, voice, cleaned, heardIn);
      if (written) phrases.push(written);
    }
    start = to;
    sound.dropBefore(start);
  };
  const soFar = (): LiveText => ({ committed: sentences(phrases), tentative: "" });

  return {
    feed: async (samples) => {
      sound.push(samples);
      const { probs, firstFrame } = await finder.streamFeed(samples);
      const ends: { to: number; speech: number }[] = [];
      probs.forEach((sure, at) => {
        const end = (firstFrame + at + 1) * frame;
        if (sure >= SPEECH || (speaking && sure >= QUIET)) {
          speaking = true;
          quiet = 0;
          spoken += 1;
        } else if (speaking && ++quiet >= pauseFrames) {
          speaking = false;
          quiet = 0;
          ends.push({ to: end, speech: spoken });
          spoken = 0;
        }
        if (spoken && end - (ends.at(-1)?.to ?? start) >= LONGEST_S * SAMPLE_RATE) {
          ends.push({ to: end, speech: spoken });
          spoken = 0;
        }
      });
      for (const end of ends) await write(end);
      // Quiet before anyone speaks is let go of, but for a moment, so the first sound isn't cut.
      if (!spoken) {
        start = Math.max(start, sound.end() - BEFORE_S * SAMPLE_RATE);
        sound.dropBefore(start);
      }
      return soFar();
    },
    end: async () => {
      try {
        await finder.streamFlush();
        await write({ to: sound.end(), speech: spoken });
        return sentences(phrases);
      } finally {
        finder.dispose();
      }
    },
    cancel: async () => finder.dispose(),
  };
}

/**
 * Starts a dictation with the chosen speech model. A model that writes down as you speak sends its
 * words as they come; any other model on this computer sends each phrase once you pause; a cloud
 * service writes everything at the end.
 */
export async function startLive(hearing: Hearing): Promise<Live> {
  const { voice } = hearing;
  const fake = fakeHeard();
  if (fake) return fakeLive(fake, hearing);
  if (isCloud(voice)) return atTheEnd(async (samples) => polish(await transcribeWithCloud(samples, hearing), voice, false));
  const model = await chosenLocalModel(voice);
  const options: EngineOptions = { language: voice.language, words: wordsFor(hearing), clean: voice.removeFillers };
  const live = await onEngine(async () => {
    const engine = await loadModel(model);
    return engine.capabilities.supportsStreaming ? streamed(model, engine, options, hearing) : null;
  }).catch((error: unknown) => {
    throw error instanceof SpeechError ? error : new SpeechError(say("speech.errors.cannotStart", { model: model.name }), { cause: error });
  });
  if (live) return live;
  const vad = await loadVad();
  if (vad) return byPhrase(model, vad, options, hearing);
  return atTheEnd(async (samples) => {
    const { text, cleaned, heardIn } = await transcribeLocal(model, samples, options);
    return polish(text, voice, cleaned, heardIn);
  });
}
