import { describe, expect, it } from "vitest";
import type { BoardModule } from "@/components/board/board";
import { groupsOf, namesGroups } from "./module-groups";

const NOW = Date.parse("2026-12-26T12:00:00Z");
const thing = (id: string, openedAt: string | null) => ({ workspace: { id: "w" }, module: { id, openedAt } }) as BoardModule;
const all = [thing("pin", null), thing("today", "2026-12-26T08:00:00Z"), thing("old", "2026-12-01T08:00:00Z"), thing("never", null)];
const shown = (isPinned: (each: BoardModule) => boolean, things = all) => groupsOf(things, isPinned, NOW).map(({ name, things: each }) => [name, each.map(({ module }) => module.id)]);

describe("groupsOf", () => {
  it("puts each module in one group: pinned, opened in the last week, or others", () => {
    expect(shown(({ module }) => module.id === "pin")).toEqual([["pinned", ["pin"]], ["recent", ["today"]], ["others", ["old", "never"]]]);
    expect(shown(({ module }) => module.id === "today")[0]).toEqual(["pinned", ["today"]]);
  });
  it("leaves out an empty group, and names one alone only when it is pinned", () => {
    const alone = groupsOf([all[3]], () => false, NOW);
    expect(alone).toHaveLength(1);
    expect(namesGroups(alone)).toBe(false);
    expect(namesGroups(groupsOf([all[3]], () => true, NOW))).toBe(true);
  });
});
