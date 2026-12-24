import { deleteSecret, KeychainError, readSecret, saveSecret, type Secret } from "@kinemate/ai";
import type { CloudSpeech, SpeechState } from "@kinemate/schema";
import { deleteModelFiles, downloadModel, fetchPauseFinder, installedModels, isReady, SPEECH_MODELS, SpeechError, speechModel, unloadModel, warmModel } from "@kinemate/speech";
import { type Said, say, t, told } from "@kinemate/words";
import { KinemateError, loadSettings, saveVoice } from "@kinemate/workspace";

/** The keychain entry of each cloud service's key. */
const KEYS: Record<CloudSpeech, Secret> = { openai: "openai-api-key", compatible: "speech-service-api-key" };

/** Runs one keychain action, and says a refusal in words a screen shows. */
async function inKeychain<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof KeychainError) throw new KinemateError("KEYCHAIN", error.said);
    throw error;
  }
}

export const readSpeechKey = (service: CloudSpeech) => inKeychain(() => readSecret(KEYS[service]));
export const saveSpeechKey = (service: CloudSpeech, key: string) => inKeychain(() => saveSecret(KEYS[service], key));
export const deleteSpeechKey = (service: CloudSpeech) => inKeychain(() => deleteSecret(KEYS[service]));

/** Whether a key is saved. A keychain that can't be read counts as none, so the Voice page still opens. */
const hasKey = (service: CloudSpeech) => readSpeechKey(service).then(Boolean, () => false);

type Download = { done: number; controller: AbortController };

/**
 * The downloads going on now, and why the last one of each model failed. The page asks for them
 * again and again while something downloads. Kept on globalThis, because Next.js may load this file
 * more than once.
 */
const STORE = Symbol.for("kinemate.speech-downloads");
function store(): { downloads: Map<string, Download>; problems: Map<string, Said> } {
  const global = globalThis as { [STORE]?: ReturnType<typeof store> };
  return (global[STORE] ??= { downloads: new Map(), problems: new Map() });
}

/** Everything the Voice page and the chat's microphone need to know. */
export async function speechState(): Promise<SpeechState> {
  const { downloads, problems } = store();
  const [{ voice }, installed, openai, service] = await Promise.all([loadSettings(), installedModels(), hasKey("openai"), hasKey("compatible")]);
  return {
    models: SPEECH_MODELS.map(({ id, name, note, quality, size, licence, englishOnly }) => {
      const going = downloads.get(id);
      const problem = problems.get(id);
      return { id, name, note: told(note), quality: t(`speech.quality.${quality}`), size, licence, englishOnly, installed: installed.has(id) && !going, download: going ? { done: going.done, total: size } : null, problem: problem && told(problem) };
    }),
    voice,
    keys: { openai, service },
    ready: isReady(voice, { installed, keys: { openai, compatible: service } }),
  };
}

/** Uses this speech model or service when you have none yet, so voice works once the first one is ready. */
async function chooseIfNone(model: string) {
  const { voice } = await loadSettings();
  if (voice.model === null) await saveVoice({ model });
}

/** The model with this id, or a 409 a screen understands. */
function modelOf(id: string) {
  const model = speechModel(id);
  if (!model) throw new KinemateError("NOT_FOUND", say("speech.errors.unknownModel"));
  return model;
}

/** Starts downloading a model, and comes back at once. Starting one that already downloads changes nothing. */
export function startDownload(id: string): void {
  const model = modelOf(id);
  const { downloads, problems } = store();
  if (downloads.has(id)) return;
  problems.delete(id);
  const going: Download = { done: 0, controller: new AbortController() };
  downloads.set(id, going);
  downloadModel(model, { signal: going.controller.signal, onProgress: (done) => (going.done = done) })
    .then(() => {
      // The pause finder comes with the first model, so live words work on the first try.
      fetchPauseFinder().catch((error: unknown) => console.warn("Kinemate couldn't download the pause finder. It tries again when you speak.", error));
      return chooseIfNone(id);
    })
    .catch((error: unknown) => {
      if (going.controller.signal.aborted) return;
      if (!(error instanceof SpeechError)) console.error(error);
      problems.set(id, error instanceof SpeechError ? error.said : say("speech.download.failed"));
    })
    .finally(() => downloads.delete(id));
}

/** Cancels a model's download, or deletes the model once it is here. Deleting the one in use leaves none chosen. */
export async function cancelOrDelete(id: string): Promise<void> {
  const model = modelOf(id);
  const going = store().downloads.get(id);
  if (going) return going.controller.abort();
  // A loaded model keeps its file open, and Windows can't delete an open file.
  await unloadModel(id);
  await deleteModelFiles(model);
  const { voice } = await loadSettings();
  if (voice.model === id) await saveVoice({ model: null });
}

/** Saves a cloud service's key, and uses the service when nothing else is chosen yet. */
export async function setUpCloud(service: CloudSpeech, key: string | undefined): Promise<void> {
  if (key) await saveSpeechKey(service, key);
  await chooseIfNone(service);
}

/** Forgets a cloud service: its key, its address for the compatible one, and the choice of it. */
export async function removeCloud(service: CloudSpeech): Promise<void> {
  await deleteSpeechKey(service);
  const { voice } = await loadSettings();
  await saveVoice({ ...(service === "compatible" && { service: null }), ...(voice.model === service && { model: null }) });
}

/**
 * Loads the chosen model on this computer, if it is downloaded, so the first words show at once.
 * Answers at once; a model that can't load says so when you speak.
 */
export async function warmSpeech(): Promise<void> {
  const { voice } = await loadSettings();
  const model = voice.on && voice.model ? speechModel(voice.model) : undefined;
  if (!model || !(await installedModels()).has(model.id)) return;
  void warmModel(model).catch(() => undefined);
}
