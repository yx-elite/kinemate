import { describe, expect, it } from "vitest";
import { encodeWav } from "./wav.ts";

describe("a WAV file", () => {
  it("holds 16-bit samples at 16,000 a second, one channel", () => {
    const bytes = encodeWav(Float32Array.from([0, 1, -1, 2]));
    const view = new DataView(bytes.buffer);
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe("RIFF");
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(40, true)).toBe(8);
    // Too loud is held at the top.
    expect([0, 1, 2, 3].map((at) => view.getInt16(44 + at * 2, true))).toEqual([0, 32767, -32767, 32767]);
  });
});
