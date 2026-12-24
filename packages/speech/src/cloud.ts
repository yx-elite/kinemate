import { type Said, say } from "@kinemate/words";
import { SpeechError } from "./errors.ts";
import { encodeWav } from "./wav.ts";

/** OpenAI's own speech service. */
export const OPENAI = { baseUrl: "https://api.openai.com/v1", model: "gpt-transcribe" };

/** How long a cloud service may take to answer. */
const ANSWER_WITHIN_MS = 120_000;

/** What is wrong with a service's address, or undefined when it is fine. */
export function serviceUrlProblem(baseUrl: string): Said | undefined {
  if (!URL.canParse(baseUrl)) return say("speech.errors.wholeAddress");
  const url = new URL(baseUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:") return say("speech.errors.addressStart");
  // A name and password in the address would be sent with every recording, and shown on the page.
  if (url.username || url.password) return say("speech.errors.addressHoldsKey");
  return undefined;
}

type Service = {
  baseUrl: string;
  model: string;
  apiKey: string | null;
  /** A language code, or undefined to let the service find it. */
  language?: string;
  /** Words the service should know, for a better guess at names. */
  words?: readonly string[];
};

/** Sends the sound to an OpenAI-style speech service as a WAV file, and returns what it wrote down. */
export async function transcribeCloud({ baseUrl, model, apiKey, language, words }: Service, samples: Float32Array): Promise<string> {
  const form = new FormData();
  form.append("file", new Blob([encodeWav(samples)], { type: "audio/wav" }), "speech.wav");
  form.append("model", model);
  if (language) form.append("language", language);
  if (words?.length) form.append("prompt", words.join(", "));
  const url = `${baseUrl.replace(/\/+$/, "")}/audio/transcriptions`;
  const response = await fetch(url, {
    method: "POST",
    headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
    body: form,
    signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
  }).catch((error: unknown) => {
    throw new SpeechError(say("speech.errors.cannotReach", { host: new URL(url).host }), { cause: error });
  });
  const body = (await response.json().catch(() => undefined)) as { text?: unknown; error?: { message?: unknown } } | undefined;
  if (response.status === 401 || response.status === 403) throw new SpeechError(say("speech.errors.keyRefused"));
  if (!response.ok) {
    const answered = say("speech.errors.serviceAnswered", { status: String(response.status) });
    throw new SpeechError(typeof body?.error?.message === "string" ? [answered, say("speech.errors.serviceSaid", { words: body.error.message })] : answered);
  }
  if (typeof body?.text !== "string") throw new SpeechError(say("speech.errors.noText"));
  return body.text;
}
