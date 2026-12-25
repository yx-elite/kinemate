import { afterEach, expect, it, vi } from "vitest";
import { DELETE as forgetKey } from "@/app/api/provider/key/route";
import { connectionOf } from "./ai-runs";
import { deleteSpeechKey, readSpeechKey, saveSpeechKey } from "./speech";
import { tempHome } from "./temp-home";

/** What the keychain fails with: a refusal, as when it is locked, or another error. */
let failure: (action: "save" | "read" | "delete") => Error;

vi.mock("@kinemate/ai", async (original) => {
  const ai = await original<typeof import("@kinemate/ai")>();
  const refused = (action: "save" | "read" | "delete") => new ai.KeychainError(action, new Error("locked"));
  const fails = (action: "save" | "read" | "delete") => async () => Promise.reject((failure ?? refused)(action));
  return { ...ai, saveSecret: fails("save"), readSecret: fails("read"), deleteSecret: fails("delete"), deleteProviderKey: fails("delete"), adapterFor: () => ({ connect: fails("read") }) };
});

tempHome();
afterEach(() => void (failure = undefined as never));

const ADDRESS = "http://127.0.0.1:3000";
const forget = () => forgetKey(new Request(`${ADDRESS}/api/provider/key`, { method: "DELETE", headers: { host: "127.0.0.1:3000", origin: ADDRESS, "content-type": "application/json" }, body: JSON.stringify({ kind: "codex" }) }), { params: Promise.resolve({}) });

it("says in words that the keychain refused, wherever the helper asks it", async () => {
  await expect(saveSpeechKey("openai", "sk")).rejects.toMatchObject({ code: "KEYCHAIN", said: { key: "ai.keychain.save" } });
  await expect(readSpeechKey("openai")).rejects.toMatchObject({ code: "KEYCHAIN", said: { key: "ai.keychain.read" } });
  await expect(deleteSpeechKey("openai")).rejects.toMatchObject({ code: "KEYCHAIN", said: { key: "ai.keychain.delete" } });
  await expect(connectionOf("codex")).rejects.toMatchObject({ code: "KEYCHAIN", said: { key: "ai.keychain.read" } });
  const answer = await forget();
  expect([answer.status, (await answer.json()).error.code]).toEqual([409, "KEYCHAIN"]);
});

it("passes on any other error as it is", async () => {
  const broken = new Error("The program is gone.");
  failure = () => broken;
  await expect(readSpeechKey("openai")).rejects.toBe(broken);
  await expect(connectionOf("codex")).rejects.toBe(broken);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect((await forget()).status).toBe(500);
});
