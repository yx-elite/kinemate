import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { LiveStart, LiveText, SpeechState } from "@kinemate/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE as removeService, PUT as setUpService } from "@/app/api/speech/cloud/compatible/route";
import { DELETE as cancelOrDelete, POST as download } from "@/app/api/speech/models/[id]/route";
import { GET as state, POST as changeVoice } from "@/app/api/speech/route";
import { DELETE as cancelLive, POST as feedLive } from "@/app/api/speech/live/[id]/route";
import { POST as endLive } from "@/app/api/speech/live/[id]/end/route";
import { POST as startLive } from "@/app/api/speech/live/route";
import { LIVE_TIMEOUT_MS } from "./speech-live";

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
const state_ = () => state(request("GET"), none);

it("lists the seven models, with nothing chosen at first", async () => {
  const answer = SpeechState.parse(await (await state(request("GET"), none)).json());
  expect(answer.models).toHaveLength(7);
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

/** Starts a dictation with the stand-in and a compatible service, and returns its id. */
async function startDictation(names: string[] = []) {
  const answer = await startLive(request("POST", JSON.stringify({ names }), "/live"), none);
  return LiveStart.parse(await answer.json()).id;
}
const sound = (seconds: number) => new Float32Array(seconds * 16_000).buffer;
const feed = (id: string, body: BodyInit = sound(0.25)) => feedLive(request("POST", body, `/live/${id}`, "application/octet-stream"), model(id));
const end = (id: string) => endLive(request("POST", undefined, `/live/${id}/end`), model(id));

describe("a dictation", () => {
  beforeEach(async () => {
    vi.stubEnv("KINEMATE_SPEECH_FAKE", "Find the cylinder.");
    await setUpService(request("PUT", JSON.stringify({ baseUrl: "https://example.com/v1", model: "whisper" })), none);
  });

  it("sets up a compatible service, and shows the words growing while you speak, then all of them", async () => {
    const state = SpeechState.parse(await (await state_()).json());
    expect(state).toMatchObject({ ready: true, voice: { model: "compatible", service: { baseUrl: "https://example.com/v1", model: "whisper" } } });
    const id = await startDictation(["Line A"]);
    expect(LiveText.parse(await (await feed(id)).json())).toEqual({ committed: "", tentative: "Find" });
    expect(LiveText.parse(await (await feed(id)).json())).toEqual({ committed: "Find", tentative: "the" });
    expect(await (await end(id)).json()).toEqual({ text: "Find the cylinder." });
    // It has ended: nothing more reaches it.
    expect((await feed(id)).status).toBe(409);
  });

  it("hears nothing more after 10 minutes, and still answers the words up to then", async () => {
    const id = await startDictation();
    for (let minute = 0; minute < 10; minute++) expect((await feed(id, sound(60))).status).toBe(200);
    const refused = await feed(id);
    expect(refused.status).toBe(409);
    expect((await refused.json()).error.message).toMatch(/10 minutes/);
    expect(await (await end(id)).json()).toEqual({ text: "Find the cylinder." });
  });

  it("is thrown away on Cancel, and when a new one starts", async () => {
    const first = await startDictation();
    const second = await startDictation();
    expect((await feed(first)).status).toBe(409);
    expect((await feed(second)).status).toBe(200);
    expect((await cancelLive(request("DELETE", undefined, `/live/${second}`), model(second))).status).toBe(200);
    expect((await end(second)).status).toBe(409);
  });

  it("ends by itself after a minute without sound", async () => {
    vi.useFakeTimers();
    try {
      const id = await startDictation();
      await vi.advanceTimersByTimeAsync(LIVE_TIMEOUT_MS - 1000);
      expect((await feed(id)).status).toBe(200);
      await vi.advanceTimersByTimeAsync(LIVE_TIMEOUT_MS + 1000);
      expect((await feed(id)).status).toBe(409);
    } finally {
      vi.useRealTimers();
    }
  });

  it("refuses sound that is not whole samples, and a dictation that doesn't exist", async () => {
    const id = await startDictation();
    expect((await feed(id, new Uint8Array(5))).status).toBe(400);
    expect((await feed(crypto.randomUUID())).status).toBe(409);
  });
});

describe("the key of a compatible service", () => {
  /** What the services were sent, by the address and the key it came with. */
  let sent: { url: string; key: string | null }[] = [];
  beforeEach(() => {
    sent = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      sent.push({ url, key: new Headers(init.headers).get("authorization") });
      return Response.json({ text: "Lift it." });
    });
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await removeService(request("DELETE"), none);
  });

  /** Sets up the service as the dialog does, says something, and gives the key its address got. */
  async function keySentTo(baseUrl: string, key?: string) {
    const state = SpeechState.parse(await (await setUpService(request("PUT", JSON.stringify({ baseUrl, model: "m", key })), none)).json());
    const id = await startDictation();
    await feed(id);
    expect(await (await end(id)).json()).toEqual({ text: "Lift it." });
    const { url, key: got } = sent.at(-1)!;
    expect(url).toBe(`${baseUrl}/audio/transcriptions`);
    expect(state.keys.service).toBe(got !== null);
    return got;
  }

  it("stays on the same server, when its path changes and the key box is left empty", async () => {
    expect(await keySentTo("https://one.example/v1", "key-of-one")).toBe("Bearer key-of-one");
    expect(await keySentTo("https://one.example/openai/v1")).toBe("Bearer key-of-one");
  });

  it.each(["https://two.example/v1", "https://one.example:8443/v1", "http://one.example/v1"])("never goes to another address, such as %s", async (other) => {
    await keySentTo("https://one.example/v1", "key-of-one");
    expect(await keySentTo(other)).toBeNull();
    // It is gone, not only held back: the first address needs it again.
    expect(await keySentTo("https://one.example/v1")).toBeNull();
    expect(await keySentTo(other, "key-of-other")).toBe("Bearer key-of-other");
  });
});
