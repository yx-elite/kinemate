import { expect, test } from "vitest";
import { planProcessing } from "./memory.ts";

const GB = 1024 ** 3;

test("the largest whole file is about 1.47 GB on 16 GB, 3.1 GB on 32 GB and 6.3 GB on 64 GB", () => {
  for (const [memory, largest] of [
    [16, 1.475],
    [32, 3.075],
    [64, 6.275],
  ]) {
    expect(planProcessing(largest * GB, memory * GB).mode).toBe("whole");
    expect(planProcessing((largest + 0.01) * GB, memory * GB).mode).toBe("pieces");
  }
});
