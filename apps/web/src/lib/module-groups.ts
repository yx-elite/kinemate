import type { BoardModule } from "@/components/board/board";

/** How long a module counts as opened lately, in milliseconds: a week. */
const LATELY = 7 * 24 * 60 * 60_000;

/** The groups a workspace's modules stand in, in this order: the ones you pinned, the ones you opened in the last week, and the others. */
export type GroupName = "pinned" | "recent" | "others";
export type ModuleGroup = { name: GroupName; things: BoardModule[] };

/** Splits modules, in their usual order, into the groups that have any. Each module is in one group only. */
export function groupsOf(things: BoardModule[], isPinned: (thing: BoardModule) => boolean, now = Date.now()): ModuleGroup[] {
  const groupOf = (thing: BoardModule): GroupName => {
    if (isPinned(thing)) return "pinned";
    const { openedAt } = thing.module;
    return openedAt && now - Date.parse(openedAt) < LATELY ? "recent" : "others";
  };
  return (["pinned", "recent", "others"] as const).map((name) => ({ name, things: things.filter((thing) => groupOf(thing) === name) })).filter((group) => group.things.length > 0);
}

/** Whether the groups say their names. A single one that isn't pinned is simply all of them. */
export const namesGroups = (groups: ModuleGroup[]) => groups.length > 1 || groups[0]?.name === "pinned";
