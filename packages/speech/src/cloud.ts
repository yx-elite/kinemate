import { SpeechError } from "./errors.ts";
import { encodeWav } from "./wav.ts";

/** OpenAI's own speech service. */
export const OPENAI = { baseUrl: "https://api.openai.com/v1", model: "gpt-transcribe" };

/** How long a cloud service may take to answer. */
const ANSWER_WITHIN_MS = 120_000;

/** What is wrong with a service's address, in plain words, or undefined when it is fine. */
export function serviceUrlProblem(baseUrl: string): string | undefined {
  if (!URL.canParse(baseUrl)) return "Write the whole address, starting with https://.";
  const url = new URL(baseUrl);
  if (url.protocol !== "https:" && url.protocol !== "http:") return "The address must start with https:// or http://.";
  // A name and password in the address would be sent with every recording, and shown on the page.
  if (url.username || url.password) return "Leave the name and password out of the address. Put a key in the API key box instead.";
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
    throw new SpeechError(`Kinemate can't reach ${new URL(url).host}. Check your internet connection, then try again.`, { cause: error });
  });
  const body = (await response.json().catch(() => undefined)) as { text?: unknown; error?: { message?: unknown } } | undefined;
  if (response.status === 401 || response.status === 403) throw new SpeechError("The speech service refused the API key. Check it in Settings › Voice.");
  if (!response.ok) {
    const said = typeof body?.error?.message === "string" ? ` It said: ${body.error.message}` : "";
    throw new SpeechError(`The speech service answered ${response.status}.${said}`);
  }
  if (typeof body?.text !== "string") throw new SpeechError("The speech service answered, but without any text.");
  return body.text;
}
