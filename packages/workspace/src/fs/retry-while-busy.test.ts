import { describe, expect, it } from "vitest";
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

describe("retryWhileBusy", () => {
  it("succeeds when the first two tries say busy", async () => {
    const { action, calls } = failing(["EBUSY", "EPERM"]);
    await expect(retryWhileBusy(action, { delayMs: 1 })).resolves.toBe("done");
    expect(calls()).toBe(3);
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
