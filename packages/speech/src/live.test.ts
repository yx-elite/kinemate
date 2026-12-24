import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, truncate, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_VOICE, type VoiceSettings } from "@kinemate/schema";
import { describe, expect, it, vi } from "vitest";
import { type ModelFile, speechModel, VAD_MODEL } from "./catalog.ts";
import { unloadModel } from "./engine.ts";
import { modelPath } from "./files.ts";
import { startLive } from "./live.ts";
import { useTempHome } from "./test-helpers.ts";

const noKey = async () => null;
const hearing = (voice: Partial<VoiceSettings>) => ({ voice: { ...DEFAULT_VOICE, ...voice }, names: ["Line A"], readKey: noKey });
const QUARTER = 4_000;

describe("a dictation", () => {
  useTempHome();

  it("with the stand-in, hears one more word for each piece, the last not yet sure, and all of it at the end", async () => {
    vi.stubEnv("KINEMATE_SPEECH_FAKE", "Um, lift the vex low pallet.");
    const live = await startLive(hearing({ model: "whisper-tiny", language: "en", vocabulary: [{ word: "Vexlo", heard: "vex low" }] }));
    expect(await live.feed(new Float32Array(QUARTER))).toEqual({ committed: "", tentative: "Um," });
    await live.feed(new Float32Array(QUARTER));
    expect(await live.feed(new Float32Array(QUARTER))).toEqual({ committed: "Lift", tentative: "the" });
    expect(await live.end()).toBe("Lift the Vexlo pallet.");
    const keepUm = await startLive(hearing({ model: "whisper-tiny", removeFillers: false }));
    expect(await keepUm.end()).toBe("Um, lift the vex low pallet.");
    const german = await startLive(hearing({ model: "whisper-tiny", language: "de" }));
    expect(await german.end()).toBe("Um, lift the vex low pallet.");
  });

  it("on Auto-detect goes by the language the model heard: um is a sound in English and a word in German", async () => {
    const heard = [
      { text: "Um, lift it.", language: "en" },
      { text: "Fahr den Lift um 20 Grad hoch.", language: "de" },
    ];
    const engine = { capabilities: { languages: ["en", "de"], supportsStreaming: false }, supports: () => false, transcribe: async () => heard.shift(), dispose: () => undefined };
    vi.doMock("transcribe-cpp", () => ({ TranscribeModel: { load: async () => engine } }));
    // Without the pause finder, all of it is written down at the end.
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const model = speechModel("whisper-tiny")!;
    await mkdir(path.dirname(modelPath(model)), { recursive: true });
    await writeFile(modelPath(model), "");
    await truncate(modelPath(model), model.size);
    const say = async () => {
      const live = await startLive(hearing({ model: model.id, language: "auto" }));
      await live.feed(new Float32Array(2 * QUARTER));
      return live.end();
    };
    expect(await say()).toBe("Lift it.");
    expect(await say()).toBe("Fahr den Lift um 20 Grad hoch.");
    await unloadModel();
    vi.doUnmock("transcribe-cpp");
  });

  it("asks for a model, or a key, first", async () => {
    await expect(startLive(hearing({ model: "whisper-tiny" }))).rejects.toThrow("Pick a speech model");
    const cloud = await startLive(hearing({ model: "openai" }));
    expect(await cloud.feed(new Float32Array(QUARTER))).toEqual({ committed: "", tentative: "" });
    await expect(cloud.end()).rejects.toThrow("OpenAI API key");
  });
});

// @local: the real engine, which no test downloads. Point KINEMATE_SPEECH_TEST_MODEL at
// whisper-tiny-Q8_0.gguf. Beside it, a hello.wav (16 kHz, 16-bit, one channel) is written down, and
// silero-vad-v6.2-F32.gguf cuts it into phrases as it streams in. KINEMATE_SPEECH_TEST_STREAMING may
// point at parakeet-unified-en-0.6b-Q8_0.gguf, a model that writes down as you speak.
//
//   KINEMATE_SPEECH_TEST_MODEL=/path/to/whisper-tiny-Q8_0.gguf pnpm exec vitest run packages/speech
const REAL = process.env.KINEMATE_SPEECH_TEST_MODEL;
const STREAMING = process.env.KINEMATE_SPEECH_TEST_STREAMING;
const beside = (file: string) => path.join(path.dirname(REAL ?? ""), file);

/** Puts a model file where Kinemate looks for it, in the test's own folder. */
async function place(model: ModelFile, from: string) {
  await mkdir(path.dirname(modelPath(model)), { recursive: true });
  await copyFile(from, modelPath(model));
}

/** The samples of a plain 16-bit WAV file, as -1 to 1. */
function pcmOf(wav: Buffer): Float32Array {
  const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2);
  return Float32Array.from(samples, (sample) => sample / 32768);
}

/** Streams a recording in quarter seconds, then a second of quiet, as a page sends it, and keeps what each piece said. */
async function dictate(voice: Partial<VoiceSettings>, samples: Float32Array) {
  const live = await startLive(hearing(voice));
  const said: string[] = [];
  const all = new Float32Array(samples.length + 16_000);
  all.set(samples);
  for (let at = 0; at < all.length; at += QUARTER) {
    const { committed, tentative } = await live.feed(all.slice(at, at + QUARTER));
    said.push(`${committed} ${tentative}`.trim());
  }
  return { said, final: await live.end() };
}

const HELLO = /find the cylinder that lifts the pallet,? and check the stopper/;

describe.skipIf(!REAL || !existsSync(REAL) || !existsSync(beside("hello.wav")))("the real engine", () => {
  useTempHome();

  it("writes everything at the end with Whisper Tiny when the pause finder is not here", { timeout: 60_000 }, async () => {
    await place(speechModel("whisper-tiny")!, REAL!);
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { said, final } = await dictate({ model: "whisper-tiny" }, pcmOf(await readFile(beside("hello.wav"))));
    expect(warn).toHaveBeenCalledOnce();
    expect(said.every((text) => text === "")).toBe(true);
    expect(final.toLowerCase()).toMatch(HELLO);
    await unloadModel();
  });

  it.skipIf(!existsSync(beside(VAD_MODEL.file)))("writes each phrase while Whisper Tiny hears the rest", { timeout: 60_000 }, async () => {
    await place(speechModel("whisper-tiny")!, REAL!);
    await place(VAD_MODEL, beside(VAD_MODEL.file));
    const { said, final } = await dictate({ model: "whisper-tiny" }, pcmOf(await readFile(beside("hello.wav"))));
    // The first phrase shows before the recording ends.
    expect(said.slice(0, -2).some((text) => /cylinder/i.test(text))).toBe(true);
    expect(final.toLowerCase().replace(/\.\s*/g, " ")).toMatch(/find the cylinder that lifts the pallet,? (and )?check the stopper/);
    await unloadModel();
  });

  it.skipIf(!STREAMING || !existsSync(STREAMING))("writes down as you speak with a streaming model", { timeout: 120_000 }, async () => {
    const model = speechModel("parakeet-unified-en-0.6b")!;
    await place(model, STREAMING!);
    const { said, final } = await dictate({ model: model.id }, pcmOf(await readFile(beside("hello.wav"))));
    expect(said.slice(0, -2).some((text) => /cylinder/i.test(text))).toBe(true);
    expect(final.toLowerCase()).toMatch(HELLO);
    await unloadModel();
  });
});
