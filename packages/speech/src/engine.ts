import type { StreamOptions, TranscribeModel } from "transcribe-cpp";
import { say } from "@kinemate/words";
import { type SpeechModel, VAD_MODEL } from "./catalog.ts";
import { SpeechError } from "./errors.ts";
import { fetchPauseFinder, modelPath } from "./files.ts";
import { SAMPLE_RATE } from "./wav.ts";

type Loaded = { id: string; engine: TranscribeModel };
type Store = { loaded?: Loaded; vad?: Promise<TranscribeModel | null>; line: Promise<unknown> };

/**
 * One model stays loaded, so the next recording is written down at once: loading takes a few
 * seconds the first time. Calls wait in one line, because a model works on one recording at a time,
 * and a swap must not dispose a model another call still uses. Kept on globalThis, because Next.js
 * may load this file more than once.
 */
const STORE = Symbol.for("kinemate.speech-engine");
function store(): Store {
  const global = globalThis as { [STORE]?: Store };
  return (global[STORE] ??= { line: Promise.resolve() });
}

/** Runs `work` after every engine call before it, and keeps the line going even when it fails. */
export function onEngine<T>(work: () => Promise<T>): Promise<T> {
  const kept = store();
  const done = kept.line.then(work);
  kept.line = done.catch(() => undefined);
  return done;
}

/** The engine's own code, loaded only when needed, so tests and the stand-in never load native code. */
const engineCode = () => import("transcribe-cpp");

/** The model, loaded. Call it only inside `onEngine`. */
export async function loadModel(model: SpeechModel): Promise<TranscribeModel> {
  const kept = store();
  if (kept.loaded?.id === model.id) return kept.loaded.engine;
  kept.loaded?.engine.dispose();
  kept.loaded = undefined;
  try {
    const engine = await (await engineCode()).TranscribeModel.load(modelPath(model));
    kept.loaded = { id: model.id, engine };
    return engine;
  } catch (error) {
    const failed = say("speech.errors.cannotLoad", { model: model.name });
    throw new SpeechError(process.platform === "win32" ? [failed, say("speech.errors.windowsNeeds")] : failed, { cause: error });
  }
}

/**
 * The small model that hears where speech pauses, loaded once, on the processor: it is tiny and
 * fast there, and leaves the graphics chip to the speech model. Downloaded first when it is not
 * here. Null when it can't be downloaded or loaded: then the words come at the end.
 */
export function loadVad(): Promise<TranscribeModel | null> {
  const kept = store();
  kept.vad ??= (async () => {
    await fetchPauseFinder();
    return (await engineCode()).TranscribeModel.load(modelPath(VAD_MODEL), { backend: "cpu" });
  })().catch((error: unknown) => {
    console.warn("Kinemate couldn't load the pause finder, so live words wait for the end.", error);
    return null;
  });
  // A failed try is tried again next time: you may be back online.
  void kept.vad.then((vad) => vad === null && (kept.vad = undefined));
  return kept.vad;
}

export type EngineOptions = {
  /** A language code, or "auto". */
  language: string;
  /** Words the model should know, when it can take them. */
  words: readonly string[];
  /** Ask the model to leave out um and uh, when it can. */
  clean: boolean;
};

/** The options this model can take, from what you chose. The same for one recording and for a stream. */
export function optionsFor(engine: TranscribeModel, { language, words, clean }: EngineOptions): StreamOptions {
  const options: StreamOptions = {};
  if (language !== "auto" && engine.capabilities.languages.includes(language)) options.language = language;
  if (clean && engine.supports("transcript_style")) options.transcriptStyle = "clean";
  if (words.length && engine.supports("vocabulary")) options.vocabulary = words;
  // Spoken numbers as digits: "twenty five millimetres" is written "25 mm", as an engineer writes it.
  if (engine.supports("itn")) options.itn = "on";
  return options;
}

/** Less sound than this holds no words: models refuse it, so it is nothing heard. */
const SHORTEST = 0.25;

/**
 * Writes down what was said, with the model on this computer. `cleaned` tells whether the model left
 * out um and uh itself, and `heardIn` which language it heard, empty when it doesn't say.
 */
export function transcribeLocal(model: SpeechModel, samples: Float32Array, options: EngineOptions): Promise<{ text: string; cleaned: boolean; heardIn: string }> {
  return onEngine(async () => {
    if (samples.length < SHORTEST * SAMPLE_RATE) return { text: "", cleaned: true, heardIn: "" };
    const engine = await loadModel(model);
    const chosen = optionsFor(engine, options);
    try {
      const result = await engine.transcribe(samples, chosen);
      return { text: result.text.trim(), cleaned: chosen.transcriptStyle === "clean", heardIn: model.englishOnly ? "en" : result.language };
    } catch (error) {
      throw new SpeechError(say("speech.errors.cannotWrite", { model: model.name }), { cause: error });
    }
  });
}

/**
 * Loads the model before you speak, with the pause finder when the model can't stream: the first
 * load takes seconds, and words should show from your first sentence.
 */
export function warmModel(model: SpeechModel): Promise<void> {
  return onEngine(async () => {
    const engine = await loadModel(model);
    if (!engine.capabilities.supportsStreaming) await loadVad();
  });
}

/** Lets go of the loaded model, such as before its file is deleted. With `id`, only that model. */
export function unloadModel(id?: string): Promise<void> {
  return onEngine(async () => {
    const kept = store();
    if (!kept.loaded || (id && kept.loaded.id !== id)) return;
    kept.loaded.engine.dispose();
    kept.loaded = undefined;
  });
}
