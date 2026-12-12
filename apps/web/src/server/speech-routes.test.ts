import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { SpeechState } from "@kinemate/schema";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PUT as setUpService } from "@/app/api/speech/cloud/compatible/route";
import { DELETE as cancelOrDelete, POST as download } from "@/app/api/speech/models/[id]/route";
import { GET as state, POST as changeVoice } from "@/app/api/speech/route";
import { POST as transcribe } from "@/app/api/speech/transcribe/route";

// The voice routes with the speech stand-in: no model is downloaded and no engine is loaded.

const home = path.join(os.tmpdir(), `km-speech-routes-${process.pid}`);
const ADDRESS = "http://127.0.0.1:3000";

beforeEach(() => {
  vi.stubEnv("KINEMATE_HOME", home);
  vi.stubEnv("PORT", "3000");
  vi.stubEnv("KINEMATE_KEYCHAIN_SERVICE", `Kinemate tests ${crypto.randomUUID()}`);
});
afterEach(() => {
  vi.unstubAllEnvs();
  return rm(home, { recursive: true, force: true });
});

/** A request from Kinemate's own page, with `body` as JSON unless it is a recording. */
function request(method: string, body?: BodyInit, query = "", type = "application/json") {
  const headers = { host: "127.0.0.1:3000", origin: ADDRESS, "content-type": type };
  return new Request(`${ADDRESS}/api/speech${query}`, body === undefined ? { method, headers } : { method, headers, body });
}
const none = { params: Promise.resolve({}) };
const model = (id: string) => ({ params: Promise.resolve({ id }) });

it("lists the seven models and the folder they go in, with nothing chosen at first", async () => {
  const answer = SpeechState.parse(await (await state(request("GET"), none)).json());
  expect(answer.models).toHaveLength(7);
  expect(answer.folder).toBe(path.join(home, "speech-models"));
  expect(answer).toMatchObject({ ready: false, voice: { model: null, on: true, mode: "auto" }, keys: { openai: false, service: false } });
});

it("changes only the voice settings sent", async () => {
  await changeVoice(request("POST", JSON.stringify({ mode: "hold" })), none);
  const answer = SpeechState.parse(await (await changeVoice(request("POST", JSON.stringify({ language: "de" })), none)).json());
  expect(answer.voice).toMatchObject({ mode: "hold", language: "de", removeFillers: true });
});

it("refuses a model it doesn't know, and a service address with a password in it", async () => {
  expect((await download(request("POST"), model("nope"))).status).toBe(409);
  expect((await cancelOrDelete(request("DELETE"), model("nope"))).status).toBe(409);
  const refused = await setUpService(request("PUT", JSON.stringify({ baseUrl: "https://me:pw@example.com/v1", model: "m" })), none);
  expect((await refused.json()).error.message).toMatch(/name and password/);
});

it("sets up a compatible service, chooses it, and writes down a recording with the stand-in", async () => {
  vi.stubEnv("KINEMATE_SPEECH_FAKE", "Find the cylinder.");
  const set = SpeechState.parse(await (await setUpService(request("PUT", JSON.stringify({ baseUrl: "https://example.com/v1", model: "whisper" })), none)).json());
  expect(set).toMatchObject({ ready: true, voice: { model: "compatible", service: { baseUrl: "https://example.com/v1", model: "whisper" } } });
  const heard = await transcribe(request("POST", new Float32Array(16_000).buffer, `/transcribe?names=${encodeURIComponent('["Line A"]')}`, "application/octet-stream"), none);
  expect(await heard.json()).toEqual({ text: "Find the cylinder." });
});

it("refuses a recording that is not whole samples", async () => {
  expect((await transcribe(request("POST", new Uint8Array(5), "/transcribe", "application/octet-stream"), none)).status).toBe(400);
});
