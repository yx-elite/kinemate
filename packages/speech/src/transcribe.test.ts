import { DEFAULT_VOICE } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { isReady } from "./transcribe.ts";

describe("voice input", () => {
  it("is ready only when the chosen model is here or its service is set up", () => {
    const keys = { openai: false, compatible: false };
    expect(isReady(DEFAULT_VOICE, { installed: new Set(["whisper-tiny"]), keys })).toBe(false);
    expect(isReady({ ...DEFAULT_VOICE, model: "whisper-tiny" }, { installed: new Set(["whisper-tiny"]), keys })).toBe(true);
    expect(isReady({ ...DEFAULT_VOICE, model: "openai" }, { installed: new Set(), keys })).toBe(false);
    expect(isReady({ ...DEFAULT_VOICE, model: "compatible", service: { baseUrl: "https://example.com", model: "m" } }, { installed: new Set(), keys })).toBe(true);
  });
});
