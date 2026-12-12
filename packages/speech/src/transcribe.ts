import type { CloudSpeech, VoiceSettings } from "@kinemate/schema";
import { speechModel } from "./catalog.ts";
import { OPENAI, serviceUrlProblem, transcribeCloud } from "./cloud.ts";
import { transcribeLocal } from "./engine.ts";
import { SpeechError } from "./errors.ts";
import { isInstalled } from "./files.ts";
import { applyHeardAs, hintWords, removeFillers } from "./words.ts";

/** Reads a cloud service's key from the keychain, or null when none is saved. */
export type ReadKey = (service: CloudSpeech) => Promise<string | null>;

/** Whether the chosen speech model can write down what you say now. */
export function isReady(voice: VoiceSettings, { installed, keys }: { installed: ReadonlySet<string>; keys: Record<CloudSpeech, boolean> }): boolean {
  if (voice.model === "openai") return keys.openai;
  if (voice.model === "compatible") return voice.service !== null;
  return voice.model !== null && installed.has(voice.model);
}

/** Writes down what was said in `samples` with the speech model chosen in `voice`. */
async function heard(samples: Float32Array, voice: VoiceSettings, words: string[], readKey: ReadKey): Promise<{ text: string; cleaned: boolean }> {
  // The stand-in for tests, like the stand-in Claude Code: it "hears" this text and loads no engine.
  const fake = process.env.KINEMATE_SPEECH_FAKE;
  if (fake) return { text: fake, cleaned: false };
  const language = voice.language === "auto" ? undefined : voice.language;
  if (voice.model === "openai") {
    const apiKey = await readKey("openai");
    if (!apiKey) throw new SpeechError("Add your OpenAI API key in Settings › Voice first.");
    return { text: await transcribeCloud({ ...OPENAI, apiKey, language, words }, samples), cleaned: false };
  }
  if (voice.model === "compatible") {
    const service = voice.service;
    if (!service) throw new SpeechError("Set up the speech service in Settings › Voice first.");
    const problem = serviceUrlProblem(service.baseUrl);
    if (problem) throw new SpeechError(problem);
    return { text: await transcribeCloud({ ...service, apiKey: await readKey("compatible"), language, words }, samples), cleaned: false };
  }
  const model = voice.model ? speechModel(voice.model) : undefined;
  if (!model || !(await isInstalled(model))) throw new SpeechError("Pick a speech model in Settings › Voice first.");
  return transcribeLocal(model, samples, { language: voice.language, words, clean: voice.removeFillers });
}

/**
 * What you said, ready for the chat's box: written down by the chosen model, with um and uh left
 * out if you asked and the model didn't do it itself, and your words written as you spell them.
 * `names` are the workspace's and module's names, a hint when `namesAsHint` is on.
 */
export async function transcribe(samples: Float32Array, voice: VoiceSettings, { names, readKey }: { names: readonly string[]; readKey: ReadKey }): Promise<string> {
  const words = hintWords(voice.vocabulary, voice.namesAsHint ? names : []);
  const { text, cleaned } = await heard(samples, voice, words, readKey);
  return applyHeardAs(voice.removeFillers && !cleaned ? removeFillers(text) : text, voice.vocabulary);
}
