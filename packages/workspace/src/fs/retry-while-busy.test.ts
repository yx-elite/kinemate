import { afterEach, describe, expect, it } from "vitest";
import { retryWhileBusy } from "./retry-while-busy.ts";

function failing(codes: string[], result = "done") {
  let calls = 0;
  const action = async () => {
    const code = codes[calls++];
    if (code) throw Object.assign(new Error(code), { code });
    return result;
  };
  return { action, calls: () => calls };
}

const platform = process.platform;
const runOn = (system: string) => Object.defineProperty(process, "platform", { value: system });
afterEach(() => runOn(platform));

describe("retryWhileBusy", () => {
  // A Mac hears "not allowed" too, from a Windows server on which someone has the file open.
  it.each(["win32", "darwin", "linux"].flatMap((system) => ["EBUSY", "EPERM", "EACCES"].map((code) => [system, code])))("succeeds on %s when the first two tries say %s", async (system, code) => {
    runOn(system);
    const { action, calls } = failing([code, code]);
    await expect(retryWhileBusy(action, { delayMs: 1 })).resolves.toBe("done");
    expect(calls()).toBe(3);
  });

  it.each(["EPERM", "EACCES"])("names both reasons when %s lasts on Windows", async (code) => {
    runOn("win32");
    const { action } = failing([code, code, code]);
    await expect(retryWhileBusy(action, { tries: 3, delayMs: 1 })).rejects.toThrow(/^Another program may be using a file here, or you don't have the right/);
  });

  it.each([
    ["darwin", "EPERM"],
    ["darwin", "EACCES"],
    ["linux", "EPERM"],
    ["linux", "EACCES"],
  ])("says on %s, when %s lasts, that you don't have the right, and names no other program", async (system, code) => {
    runOn(system);
    const { action } = failing([code, code, code]);
    const failure = await retryWhileBusy(action, { tries: 3, delayMs: 1 }).catch((error: Error) => error.message);
    expect(failure).toMatch(/^You don't have the right to read and write/);
    expect(failure).not.toMatch(/program/);
  });

  it("stops with a clear error after the last try", async () => {
    const { action, calls } = failing(["EBUSY", "EBUSY", "EBUSY"]);
    await expect(retryWhileBusy(action, { tries: 3, delayMs: 1 })).rejects.toMatchObject({ code: "FILE_BUSY" });
    expect(calls()).toBe(3);
  });

  it("doesn't retry other errors", async () => {
    const { action, calls } = failing(["ENOENT"]);
    await expect(retryWhileBusy(action, { delayMs: 1 })).rejects.toMatchObject({ code: "ENOENT" });
    expect(calls()).toBe(1);
  });
});
