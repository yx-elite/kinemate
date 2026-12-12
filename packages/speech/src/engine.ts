import type { TranscribeModel, TranscribeOptions } from "transcribe-cpp";
import type { SpeechModel } from "./catalog.ts";
import { SpeechError } from "./errors.ts";
import { modelPath } from "./files.ts";
import { SAMPLE_RATE } from "./wav.ts";

type Loaded = { id: string; engine: TranscribeModel };

/**
 * One model stays loaded, so the next recording is written down at once: loading takes a few
 * seconds the first time. Calls wait in one line, because a model works on one recording at a time,
 * and a swap must not dispose a model another call still uses. Kept on globalThis, because Next.js
 * may load this file more than once.
 */
const STORE = Symbol.for("kinemate.speech-engine");
function store(): { loaded?: Loaded; line: Promise<unknown> } {
  const global = globalThis as { [STORE]?: { loaded?: Loaded; line: Promise<unknown> } };
  return (global[STORE] ??= { line: Promise.resolve() });
}

/** Runs `work` after every call before it, and keeps the line going even when it fails. */
function inLine<T>(work: () => Promise<T>): Promise<T> {
  const kept = store();
  const done = kept.line.then(work);
  kept.line = done.catch(() => undefined);
  return done;
}

async function load(model: SpeechModel): Promise<TranscribeModel> {
  const kept = store();
  if (kept.loaded?.id === model.id) return kept.loaded.engine;
  kept.loaded?.engine.dispose();
  kept.loaded = undefined;
  try {
    // Loaded only when needed, so tests and the stand-in never load native code.
    const { TranscribeModel } = await import("transcribe-cpp");
    const engine = await TranscribeModel.load(modelPath(model));
    kept.loaded = { id: model.id, engine };
    return engine;
  } catch (error) {
    const windows = process.platform === "win32" ? " On Windows, install the latest Microsoft Visual C++ Redistributable (2015–2022, x64), then restart Kinemate." : "";
    throw new SpeechError(`Kinemate couldn't load ${model.name}.${windows}`, { cause: error });
  }
}

type Options = {
  /** A language code, or "auto". */
  language: string;
  /** Words the model should know, when it can take them. */
  words: readonly string[];
  /** Ask the model to leave out um and uh, when it can. */
  clean: boolean;
};

/** Less sound than this holds no words: models refuse it, so it is nothing heard. */
const SHORTEST = 0.25;

/** Writes down what was said, with the model on this computer. `cleaned` tells whether the model left out um and uh itself. */
export function transcribeLocal(model: SpeechModel, samples: Float32Array, { language, words, clean }: Options): Promise<{ text: string; cleaned: boolean }> {
  return inLine(async () => {
    if (samples.length < SHORTEST * SAMPLE_RATE) return { text: "", cleaned: true };
    const engine = await load(model);
    const options: TranscribeOptions = {};
    if (language !== "auto" && engine.capabilities.languages.includes(language)) options.language = language;
    if (clean && engine.supports("transcript_style")) options.transcriptStyle = "clean";
    if (words.length && engine.supports("vocabulary")) options.vocabulary = words;
    // Spoken numbers as digits: "twenty five millimetres" is written "25 mm", as an engineer writes it.
    if (engine.supports("itn")) options.itn = "on";
    try {
      const result = await engine.transcribe(samples, options);
      return { text: result.text.trim(), cleaned: options.transcriptStyle === "clean" };
    } catch (error) {
      throw new SpeechError(`${model.name} couldn't write down what you said. Try a shorter recording.`, { cause: error });
    }
  });
}

/** Lets go of the loaded model, such as before its file is deleted. With `id`, only that model. */
export function unloadModel(id?: string): Promise<void> {
  return inLine(async () => {
    const kept = store();
    if (!kept.loaded || (id && kept.loaded.id !== id)) return;
    kept.loaded.engine.dispose();
    kept.loaded = undefined;
  });
}
