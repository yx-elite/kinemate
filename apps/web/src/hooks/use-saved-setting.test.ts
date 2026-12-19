import { describe, expect, it } from "vitest";
import { savedEdits } from "./use-saved-setting";

const model = (sub: string, value: string) => ({ key: `models.${sub}`, field: "models", sub, value });
const shown: Record<string, unknown> = { "models.claude": "m0", "models.codex": "x0", spendingLimitUsd: 2 };
const now = (entry: { key: string }) => shown[entry.key];

describe("savedEdits", () => {
  it("puts back the model last saved when two changes of it both fail", () => {
    const edits = savedEdits();
    const first = edits.start([model("claude", "m1")], now);
    const second = edits.start([model("claude", "m2")], now);
    // The newer change still waits, so the first failure puts nothing back.
    expect(edits.failed(first)).toEqual([]);
    expect(edits.failed(second)).toEqual([model("claude", "m0")]);
  });

  it("puts back one AI's model without undoing a newer change of another AI's", () => {
    const edits = savedEdits();
    const claude = edits.start([model("claude", "m1")], now);
    const codex = edits.start([model("codex", "x1")], now);
    expect(edits.failed(claude)).toEqual([model("claude", "m0")]);
    edits.saved(codex);
  });

  it("puts back a newer saved value, never an older one", () => {
    const edits = savedEdits();
    const limit = (value: number) => ({ key: "spendingLimitUsd", field: "spendingLimitUsd", value });
    const five = edits.start([limit(5)], now);
    const ten = edits.start([limit(10)], now);
    const one = edits.start([limit(1)], now);
    edits.failed(five);
    edits.saved(ten);
    expect(edits.failed(one)).toEqual([limit(10)]);
  });
});
