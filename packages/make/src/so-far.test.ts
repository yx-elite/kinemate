import { expect, it } from "vitest";
import { readSoFar } from "./so-far.ts";

const whole = { step: 'A "base", and {more}', sizes: [{ name: "a", value: 1 }], parts: [{ id: "base", ports: [{ name: "top", at: [0, 0, 1] }] }, { id: "cover", ports: [] }], finished: true };

it("gives only finished entries at every letter, and never fewer than before", () => {
  const text = JSON.stringify(whole);
  let most = 0;
  const seen = new Set<string>();
  for (let n = 1; n <= text.length; n++) {
    const read = readSoFar(text.slice(0, n));
    if (!read) continue;
    const { parts = [], sizes = [] } = read.value as Partial<typeof whole>;
    for (const part of parts) expect(whole.parts).toContainEqual(part);
    for (const size of sizes) expect(whole.sizes).toContainEqual(size);
    expect(parts.length).toBeGreaterThanOrEqual(most);
    most = parts.length;
    seen.add(`${sizes.length} ${parts.length}`);
  }
  expect([...seen]).toEqual(["0 0", "1 0", "1 1", "1 2"]);
});

it("says nothing while nothing is finished", () => {
  expect(readSoFar('{"step":"Ba')).toBeNull();
  expect(readSoFar('{"parts":[{"id":"base","places":[')).toBeNull();
});
