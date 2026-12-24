import { say } from "@kinemate/words";
import { describe, expect, it } from "vitest";
import { serviceUrlProblem, transcribeCloud } from "./cloud.ts";
import { localServer } from "./test-helpers.ts";

let last: { url?: string; authorization?: string; body: string } = { body: "" };

// A pretend speech service: it answers with the text, or refuses a wrong key.
const host = await localServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on("data", (chunk: Buffer) => chunks.push(chunk));
  request.on("end", () => {
    last = { url: request.url, authorization: request.headers.authorization, body: Buffer.concat(chunks).toString("latin1") };
    if (request.headers.authorization === "Bearer wrong") return response.writeHead(401).end();
    response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ text: "Lift the pallet." }));
  });
});

describe("a cloud speech service", () => {
  it("gets a WAV file, the model, the language and the words, and its text comes back", async () => {
    const text = await transcribeCloud({ baseUrl: `${host}/v1/`, model: "gpt-transcribe", apiKey: "sk-test", language: "en", words: ["Vexlo", "Infeed"] }, new Float32Array(1600));
    expect(text).toBe("Lift the pallet.");
    expect(last.url).toBe("/v1/audio/transcriptions");
    expect(last.authorization).toBe("Bearer sk-test");
    for (const part of ["RIFF", "gpt-transcribe", 'name="language"', "Vexlo, Infeed"]) expect(last.body).toContain(part);
  });

  it("sends no key when none is saved, and says when a key is refused", async () => {
    await transcribeCloud({ baseUrl: host, model: "m", apiKey: null }, new Float32Array(10));
    expect(last.authorization).toBeUndefined();
    await expect(transcribeCloud({ baseUrl: host, model: "m", apiKey: "wrong" }, new Float32Array(10))).rejects.toThrow("refused the API key");
  });

  it("takes only a plain http or https address", () => {
    expect(serviceUrlProblem("https://api.groq.com/openai/v1")).toBeUndefined();
    expect(serviceUrlProblem("api.groq.com")).toEqual(say("speech.errors.wholeAddress"));
    expect(serviceUrlProblem("ftp://example.com")).toEqual(say("speech.errors.addressStart"));
    expect(serviceUrlProblem("https://me:secret@example.com/v1")).toEqual(say("speech.errors.addressHoldsKey"));
  });
});
