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

test("a piece may hold as much as the largest whole file", () => {
  for (const memory of [16, 32, 64]) {
    const { most } = planProcessing(100 * GB, memory * GB);
    expect(planProcessing(most, memory * GB).mode).toBe("whole");
    expect(planProcessing(most + 1, memory * GB).mode).toBe("pieces");
  }
});
