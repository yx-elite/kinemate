import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { saveVoice } from "@kinemate/workspace";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST as endLive } from "@/app/api/speech/live/[id]/end/route";
import { DELETE as cancelLive, POST as feedLive } from "@/app/api/speech/live/[id]/route";
import { POST as startLive } from "@/app/api/speech/live/route";
import { startDictation } from "./dictation";

// The page's half of a dictation against the helper's own routes, with sound made here: no microphone and no speech model.

const HELPER = "http://127.0.0.1:3000";
const SECOND = 16_000;
let home = "";
let service: Server;

/** Has the pretend speech service on this computer answer at `port`, or at a free one. */
const listen = (port = 0) => new Promise<number>((done) => service.listen(port, "127.0.0.1", () => done((service.address() as AddressInfo).port)));
const close = () => new Promise<void>((done) => service.close(() => done()));

beforeEach(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), "km-dictation-"));
  vi.stubEnv("KINEMATE_HOME", home);
  vi.stubEnv("PORT", "3000");
  vi.stubEnv("KINEMATE_KEYCHAIN_SERVICE", `Kinemate tests ${crypto.randomUUID()}`);
  const outside = fetch;
  vi.stubGlobal("fetch", (address: string | URL, init: RequestInit = {}) => {
    const live = /^\/api\/speech\/live(?:\/([^/]+))?(\/end)?$/.exec(String(address));
    if (!live) return outside(address, init);
    const [route, id, end] = live;
    const request = new Request(`${HELPER}${route}`, { ...init, headers: { ...(init.headers as Record<string, string>), host: "127.0.0.1:3000", origin: HELPER } });
    const asked = { params: Promise.resolve({ id }) };
    if (!id) return startLive(request, asked);
    if (end) return endLive(request, asked);
    return init.method === "DELETE" ? cancelLive(request, asked) : feedLive(request, asked);
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

/** A dictation, with what the page hears from it. */
function dictate() {
  const onText = vi.fn();
  const onFail = vi.fn();
  return { ...startDictation(["Line A"], { onText, onFail }), onText, onFail };
}

/** A dictation the speech stand-in writes down, one more word for each piece. */
async function dictateToStandIn() {
  vi.stubEnv("KINEMATE_SPEECH_FAKE", "Find the cylinder.");
  await saveVoice({ model: "compatible", service: { baseUrl: "https://speech.example/v1", model: "m" } });
  return dictate();
}

it("at 10 minutes it stops, and every word up to then is written down", async () => {
  const { hear, end, onText, onFail } = await dictateToStandIn();
  hear(new Float32Array(600 * SECOND));
  await vi.waitFor(() => expect(onText).toHaveBeenCalled());
  hear(new Float32Array(SECOND));
  await vi.waitFor(() => expect(onFail).toHaveBeenCalled());
  expect(await end()).toEqual({ text: "Find the cylinder.", failure: expect.objectContaining({ message: expect.stringContaining("10 minutes") }) });
});

it("when the helper lets go of it, the words you saw so far stay", async () => {
  const { hear, end, onText, onFail } = await dictateToStandIn();
  for (const words of ["Find", "the"]) {
    hear(new Float32Array(SECOND));
    await vi.waitFor(() => expect(onText).toHaveBeenLastCalledWith(expect.objectContaining({ tentative: words })));
  }
  // Another window starts one: the helper keeps one at a time.
  await dictate().end();
  hear(new Float32Array(SECOND));
  await vi.waitFor(() => expect(onFail).toHaveBeenCalled());
  expect(await end()).toEqual({ text: "Find the", failure: expect.any(Error) });
});

it("a recording the cloud service couldn't be reached for is kept whole, to send again without speaking again", async () => {
  const got: number[] = [];
  service = createServer((request, response) => {
    let bytes = 0;
    request.on("data", (chunk: Buffer) => (bytes += chunk.length));
    request.on("end", () => {
      got.push(bytes);
      response.writeHead(200, { "content-type": "application/json", connection: "close" }).end(JSON.stringify({ text: "Lift it." }));
    });
  });
  const port = await listen();
  await close();
  await saveVoice({ model: "compatible", service: { baseUrl: `http://127.0.0.1:${port}/v1`, model: "m" } });
  const { hear, end, sound } = dictate();
  hear(new Float32Array(SECOND));
  hear(new Float32Array(SECOND));
  expect(await end()).toEqual({ text: "", failure: expect.objectContaining({ message: expect.stringContaining("can't reach") }) });

  await listen(port);
  const again = startDictation(["Line A"], { onText: vi.fn(), onFail: vi.fn() }, sound());
  expect(await again.end()).toEqual({ text: "Lift it." });
  await close();
  // Both seconds went, two bytes a sample.
  expect(got).toHaveLength(1);
  expect(got[0]).toBeGreaterThan(2 * SECOND * 2);
});
