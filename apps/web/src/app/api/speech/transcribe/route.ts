import { SAMPLE_RATE, transcribe } from "@kinemate/speech";
import { KinemateError, loadSettings } from "@kinemate/workspace";
import { z } from "zod";
import { defineRoute, fail } from "@/server/define-route";
import { readSpeechKey } from "@/server/speech";

/** The longest recording Kinemate writes down: 10 minutes of 4-byte samples. */
const MOST_BYTES = 10 * 60 * SAMPLE_RATE * 4;

/** The workspace's and module's names, as a JSON list, for a better guess at them. Anything else is no names. */
function namesOf(text: string | undefined): string[] {
  try {
    return z.array(z.string().max(100)).max(4).parse(JSON.parse(text ?? "[]"));
  } catch {
    return [];
  }
}

const tooLong = () => fail(413, "TOO_LONG", "That recording is longer than 10 minutes. Say it in parts.");

/**
 * Writes down what you said. The body is the recording: 32-bit float samples, little-endian, 16,000
 * a second, one channel, as the chat's microphone records them. Answers `{ text }`.
 */
export const POST = defineRoute({
  input: z.object({ names: z.string().max(1000).optional() }),
  fileBody: true,
  handler: async ({ names }, _, request) => {
    // Checked before and after reading: a browser may leave the length out.
    if (Number(request.headers.get("content-length") ?? 0) > MOST_BYTES) return tooLong();
    const body = await request.arrayBuffer();
    if (body.byteLength > MOST_BYTES) return tooLong();
    if (body.byteLength % 4 !== 0) return fail(400, "BAD_REQUEST", "The recording is not whole.");
    const { voice } = await loadSettings();
    if (!voice.on) throw new KinemateError("VOICE_OFF", "Voice input is off. Turn it on in Settings › Voice.");
    const text = await transcribe(new Float32Array(body), voice, { names: namesOf(names), readKey: readSpeechKey });
    return { text };
  },
});
