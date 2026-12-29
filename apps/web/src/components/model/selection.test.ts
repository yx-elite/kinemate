import { describe, expect, it } from "vitest";
import { holdsRow, outermost, rowRange, samePaths, withPick, withRow } from "./selection";

const row = (path: string) => ({ path, paths: [path], open: false });
const copies = (open: boolean) => ({ path: null, paths: ["Line/Leg:1", "Line/Leg:2"], open });

describe("selecting several parts", () => {
  it("counts a part inside a selected sub-assembly once", () => {
    expect(outermost(["Line/Frame/Leg:1", "Line/Frame", "Line/Motor"])).toEqual(["Line/Frame", "Line/Motor"]);
    // A name that only starts the same is no sub-assembly of it.
    expect(outermost(["Line/Leg:1", "Line/Leg:10"])).toEqual(["Line/Leg:1", "Line/Leg:10"]);
  });

  it("adds a part with Shift in 3D, and takes out the one that carries the mark", () => {
    expect(withPick(["Line/Motor"], "Line/Leg:1")).toEqual({ paths: ["Line/Motor", "Line/Leg:1"], lead: "Line/Leg:1" });
    expect(withPick(["Line/Motor", "Line/Leg:1"], "Line/Leg:1")).toEqual({ paths: ["Line/Motor"], lead: null });
    expect(withPick(["Line/Motor", "Line/Frame"], "Line/Frame/Leg:1").paths).toEqual(["Line/Motor"]);
  });

  it("adds a row or takes it out, and a row of copies as a whole", () => {
    expect(withRow(["Line/Motor"], row("Line/Lift"))).toEqual({ paths: ["Line/Motor", "Line/Lift"], lead: "Line/Lift" });
    expect(withRow(["Line/Motor", "Line/Lift"], row("Line/Lift")).paths).toEqual(["Line/Motor"]);
    // With one copy selected, the row adds the rest first.
    expect(withRow(["Line/Leg:2"], copies(false))).toEqual({ paths: ["Line/Leg:1", "Line/Leg:2"], lead: null });
    expect(withRow(["Line/Motor", "Line/Leg:1", "Line/Leg:2"], copies(false)).paths).toEqual(["Line/Motor"]);
  });

  it("selects the rows between two, either way round, and only the copies in reach when their row is open", () => {
    const shut = [row("Line/Motor"), copies(false), row("Line/Lift")];
    expect(rowRange(shut, 2, 0)).toEqual(rowRange(shut, 0, 2));
    expect(rowRange(shut, 0, 1)).toEqual(["Line/Motor", "Line/Leg:1", "Line/Leg:2"]);
    expect(rowRange([row("Line/Motor"), copies(true), row("Line/Leg:1"), row("Line/Leg:2")], 0, 2)).toEqual(["Line/Motor", "Line/Leg:1"]);
  });

  it("knows the same parts in another order", () => {
    expect([holdsRow(["a/b", "c"], { paths: ["a/b/d"] }), holdsRow(["a/b", "c"], { paths: ["c", "a"] })]).toEqual([true, false]);
    expect([samePaths(["a", "b"], ["b", "a"]), samePaths(["a", "b"], ["a", "c"]), samePaths(["a"], ["a", "b"])]).toEqual([true, false, false]);
  });
});
