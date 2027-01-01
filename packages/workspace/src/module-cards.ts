import { stat } from "node:fs/promises";
import { type AppSettings, cyclesOf, type ModuleCard, type ModuleSummary, pinOf, timing, usualOrder } from "@kinemate/schema";
import { readCache } from "./cache.ts";
import { newestRecord } from "./fs/numbered-folders.ts";
import { readCycles } from "./motion.ts";
import { modulePaths } from "./paths.ts";
import { loadSettings } from "./settings-store.ts";
import { versionsIn } from "./records.ts";

/** What a card says of the cycles of a module. */
type CyclesSaid = Pick<ModuleCard, "cycle" | "cycles">;
const NO_CYCLE: CyclesSaid = { cycle: null, cycles: 0 };

/** The same of each motion.json read so far, by its path, with the size and time of the file it came from. */
const cycles = new Map<string, { bytes: number; changed: number; said: CyclesSaid }>();

/**
 * How long a module's cycle takes, in seconds, or null while it has none, and how many it has. A motion.json can be half a MB and a page
 * lists many modules, so the file is read again only once its size or time changed.
 */
async function cyclesSaid(root: string, moduleId: string): Promise<CyclesSaid> {
  const file = modulePaths(root, moduleId).motion;
  const found = await stat(file).catch(() => undefined);
  if (!found) return NO_CYCLE;
  const known = cycles.get(file);
  if (known?.bytes === found.size && known.changed === found.mtimeMs) return known.said;
  const all = cyclesOf(await readCycles(root, moduleId));
  const first = all.find(({ steps }) => steps.length > 0);
  const said: CyclesSaid = { cycle: first ? timing(first.steps).cycle : null, cycles: all.length };
  cycles.set(file, { bytes: found.size, changed: found.mtimeMs, said });
  return said;
}

/** What `read` finds, or null when it fails: a file that can't be read is no reason to hide its module, whose own page says what is wrong. */
const orNull = <T>(read: Promise<T | null>) => read.catch(() => null);

type Kept = Pick<AppSettings, "pinned" | "recentModules">;

/** Modules of the workspace `id` in their usual order: pinned, then opened last. `openedAt` says when you opened each. */
export function inUsualOrder<M extends ModuleSummary>(id: string, modules: readonly M[], { pinned, recentModules }: Kept): (M & { openedAt: string | null })[] {
  const pins = new Set(pinned);
  const opened = new Map(recentModules.filter((entry) => entry.workspaceId === id).map((entry) => [entry.moduleId, entry.lastOpenedAt]));
  const placed = (module: M & { openedAt: string | null }) => ({ ...module, pinned: pins.has(pinOf(id, module.id)) });
  return modules.map((module) => ({ ...module, openedAt: opened.get(module.id) ?? null })).sort((a, b) => usualOrder(placed(a), placed(b)));
}

/** The modules of the workspace at `path` with what their cards say, in their usual order. `most` reads only the first few. */
export async function moduleCards(workspace: { id: string; path: string }, modules: readonly ModuleSummary[], { most, settings }: { most?: number; settings?: Kept } = {}): Promise<ModuleCard[]> {
  const { id: workspaceId, path: root } = workspace;
  const shown = inUsualOrder(workspaceId, modules, settings ?? (await loadSettings())).slice(0, most);
  return Promise.all(
    shown.map(async (module) => {
      const { id, revision } = module;
      const [model, cycles, version] = await Promise.all([revision ? orNull(readCache(root, id, revision, "model")) : null, orNull(cyclesSaid(root, id)), orNull(newestRecord(versionsIn(modulePaths(root, id))))]);
      return { ...module, parts: model?.counts.parts ?? null, ...(cycles ?? NO_CYCLE), version };
    }),
  );
}
