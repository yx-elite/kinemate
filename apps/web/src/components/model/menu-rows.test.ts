import { describe, expect, it } from "vitest";
import { steadyRows } from "./menu-rows";
import type { MenuEntry } from "./part-menu";

describe("the rows of an open menu", () => {
  const opened: MenuEntry[] = [{ label: "Hide" }, "line", { label: "Copy part number" }];

  it("keeps its rows in place when a new one comes, and takes each row as it is now", () => {
    const now: MenuEntry[] = [{ label: "Hide", on: true }, "line", { label: "Add to chat" }, { label: "Copy part number" }];
    expect(steadyRows(opened, now)).toEqual([{ label: "Hide", on: true }, "line", { label: "Copy part number" }]);
  });

  it("switches a row off when it goes, and shows one that only changed its words", () => {
    expect(steadyRows(opened, ["line", { label: "Copy part number" }])).toEqual([{ label: "Hide", disabled: true }, "line", { label: "Copy part number" }]);
    const renamed: MenuEntry[] = [{ label: "Show" }, "line", { label: "Copy part number" }];
    expect(steadyRows(opened, renamed)).toBe(renamed);
  });
});
