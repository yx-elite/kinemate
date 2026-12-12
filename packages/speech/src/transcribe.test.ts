import { copyFile, mkdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { DEFAULT_VOICE } from "@kinemate/schema";
import { describe, expect, it, vi } from "vitest";
import { speechModel } from "./catalog.ts";
import { unloadModel } from "./engine.ts";
import { modelPath } from "./files.ts";
import { useTempHome } from "./test-helpers.ts";
import { isReady, transcribe } from "./transcribe.ts";

const noKey = async () => null;

describe("writing down what you said", () => {
  useTempHome();

  it("uses the stand-in when KINEMATE_SPEECH_FAKE is set, then leaves out fillers and writes your words", async () => {
    vi.stubEnv("KINEMATE_SPEECH_FAKE", "Um, check the fest oh valve.");
    const voice = { ...DEFAULT_VOICE, model: "whisper-tiny", vocabulary: [{ word: "Festo", heard: "fest oh" }] };
    expect(await transcribe(new Float32Array(16_000), voice, { names: [], readKey: noKey })).toBe("Check the Festo valve.");
    expect(await transcribe(new Float32Array(16_000), { ...voice, removeFillers: false }, { names: [], readKey: noKey })).toBe("Um, check the Festo valve.");
  });

  it("asks for a model first when none is here", async () => {
    await expect(transcribe(new Float32Array(16_000), { ...DEFAULT_VOICE, model: "whisper-tiny" }, { names: [], readKey: noKey })).rejects.toThrow("Pick a speech model");
    await expect(transcribe(new Float32Array(16_000), { ...DEFAULT_VOICE, model: "openai" }, { names: [], readKey: noKey })).rejects.toThrow("OpenAI API key");
  });

  it("is ready only when the chosen model is here or its service is set up", () => {
    const keys = { openai: false, compatible: false };
    expect(isReady(DEFAULT_VOICE, { installed: new Set(["whisper-tiny"]), keys })).toBe(false);
    expect(isReady({ ...DEFAULT_VOICE, model: "whisper-tiny" }, { installed: new Set(["whisper-tiny"]), keys })).toBe(true);
    expect(isReady({ ...DEFAULT_VOICE, model: "openai" }, { installed: new Set(), keys })).toBe(false);
    expect(isReady({ ...DEFAULT_VOICE, model: "compatible", service: { baseUrl: "https://example.com", model: "m" } }, { installed: new Set(), keys })).toBe(true);
  });
});

// @local: the real engine with Whisper Tiny, which is never downloaded by a test. Point
// KINEMATE_SPEECH_TEST_MODEL at whisper-tiny-Q8_0.gguf; a hello.wav (16 kHz, 16-bit, one channel)
// beside it is written down too.
//
//   KINEMATE_SPEECH_TEST_MODEL=/path/to/whisper-tiny-Q8_0.gguf pnpm exec vitest run packages/speech
const REAL = process.env.KINEMATE_SPEECH_TEST_MODEL;
describe.skipIf(!REAL || !existsSync(REAL))("the real engine", () => {
  useTempHome();

  it("loads Whisper Tiny and writes down a recording", { timeout: 60_000 }, async () => {
    const model = speechModel("whisper-tiny")!;
    await mkdir(path.dirname(modelPath(model)), { recursive: true });
    await copyFile(REAL!, modelPath(model));
    const wav = path.join(path.dirname(REAL!), "hello.wav");
    const samples = existsSync(wav) ? pcmOf(await readFile(wav)) : new Float32Array(16_000);
    const text = await transcribe(samples, { ...DEFAULT_VOICE, model: model.id }, { names: [], readKey: noKey });
    if (existsSync(wav)) expect(text.toLowerCase()).toContain("cylinder");
    else expect(typeof text).toBe("string");
    await unloadModel();
  });
});

/** The samples of a plain 16-bit WAV file, as -1 to 1. */
function pcmOf(wav: Buffer): Float32Array {
  const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2);
  return Float32Array.from(samples, (sample) => sample / 32768);
}
