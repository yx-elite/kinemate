import type { CloudSpeech, VoiceSettings } from "@kinemate/schema";
import { say } from "@kinemate/words";
import { type SpeechModel, speechModel } from "./catalog.ts";
import { OPENAI, serviceUrlProblem, transcribeCloud } from "./cloud.ts";
import { transcribeLocal } from "./engine.ts";
import { SpeechError } from "./errors.ts";
import { isInstalled } from "./files.ts";
import { applyHeardAs, hintWords, removeFillers } from "./words.ts";

/** Reads a cloud service's key from the keychain, or null when none is saved. */
export type ReadKey = (service: CloudSpeech) => Promise<string | null>;

/** What a recording is written down with: your choices, and the names that help spell. */
export type Hearing = { voice: VoiceSettings; names: readonly string[]; readKey: ReadKey };

/** Whether the chosen speech model can write down what you say now. */
export function isReady(voice: VoiceSettings, { installed, keys }: { installed: ReadonlySet<string>; keys: Record<CloudSpeech, boolean> }): boolean {
  if (voice.model === "openai") return keys.openai;
  if (voice.model === "compatible") return voice.service !== null;
  return voice.model !== null && installed.has(voice.model);
}

/** The words to tell the model about: yours, and the names when you asked for them. */
export const wordsFor = ({ voice, names }: Hearing) => hintWords(voice.vocabulary, voice.namesAsHint ? names : []);

/** The stand-in for tests, like the stand-in Claude Code: it "hears" this text and loads no engine. */
export const fakeHeard = () => process.env.KINEMATE_SPEECH_FAKE || undefined;

/** The chosen model on this computer, once downloaded. */
export async function chosenLocalModel(voice: VoiceSettings): Promise<SpeechModel> {
  const model = voice.model ? speechModel(voice.model) : undefined;
  if (!model || !(await isInstalled(model))) throw new SpeechError(say("speech.errors.pickModel"));
  return model;
}

/** Writes down a recording with the chosen cloud service. */
export async function transcribeWithCloud(samples: Float32Array, hearing: Hearing): Promise<string> {
  const { voice, readKey } = hearing;
  const language = voice.language === "auto" ? undefined : voice.language;
  if (voice.model === "openai") {
    const apiKey = await readKey("openai");
    if (!apiKey) throw new SpeechError(say("speech.errors.addKey"));
    return transcribeCloud({ ...OPENAI, apiKey, language, words: wordsFor(hearing) }, samples);
  }
  const service = voice.service;
  if (!service) throw new SpeechError(say("speech.errors.setUpService"));
  const problem = serviceUrlProblem(service.baseUrl);
  if (problem) throw new SpeechError(problem);
  return transcribeCloud({ ...service, apiKey: await readKey("compatible"), language, words: wordsFor(hearing) }, samples);
}

/** Whether the chosen speech model is a cloud service. */
export const isCloud = (voice: VoiceSettings) => voice.model === "openai" || voice.model === "compatible";

/**
 * What the model wrote, ready for the chat's box: um and uh left out if you asked and the model
 * didn't do it itself, and your words written as you spell them. `heardIn` is the language the model
 * heard, when it says so. Else it is the one you picked.
 */
export function polish(text: string, voice: VoiceSettings, cleaned: boolean, heardIn?: string): string {
  return applyHeardAs(voice.removeFillers && !cleaned ? removeFillers(text, heardIn || voice.language) : text, voice.vocabulary);
}
