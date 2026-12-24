/** What a pin points at, as settings.json keeps it: a workspace's id, or a module's as "<workspace>/<module>". */
export const pinOf = (workspaceId: string, moduleId?: string) => (moduleId === undefined ? workspaceId : `${workspaceId}/${moduleId}`);

/** What is pinned once `id` is pinned or, with `on` false, no longer is. */
export const withPin = (pinned: readonly string[], { id, on }: { id: string; on: boolean }) => [...pinned.filter((pin) => pin !== id), ...(on ? [id] : [])];

/** Where a workspace or a module stands among its likes. `openedAt` is null for one you never opened on this computer. */
type Placed = { pinned: boolean; openedAt: string | null; updatedAt?: string; name: string };

const later = (a: string | null | undefined, b: string | null | undefined) => (b ?? "").localeCompare(a ?? "");

/**
 * The one order of workspaces and of modules, wherever they are listed: the ones you pinned first, then by when you
 * opened them last, then by when they changed last, then by name.
 */
export const usualOrder = (a: Placed, b: Placed) =>
  Number(b.pinned) - Number(a.pinned) || later(a.openedAt, b.openedAt) || later(a.updatedAt, b.updatedAt) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
