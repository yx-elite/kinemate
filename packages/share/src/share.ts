import { cycleOf, isUnder, type Playback, playedOf } from "@kinemate/schema";
import { type DrawnPart, modelForSharing, openModel, partsOf, pathsIn } from "./model.ts";
import { writePage } from "./page.ts";
import { type Asked, cyclesOut, leftOut, type MachineToShare, playbackOf, withOnly } from "./playback.ts";
import { readPlayer } from "./read-player.ts";
import { createRenamer, type Rename } from "./renamer.ts";

/**
 * A machine as one offline HTML page, piece by piece, as `asked`. `model` is its model file as
 * Kinemate packed it, and `player` the folder of the built player. A `preview` keeps every part in
 * the model, so any choice can show later without a new page.
 */
export async function shareMachine({ machine, model, asked, player, preview = false }: { machine: MachineToShare; model: Uint8Array; asked: Asked; player: string; preview?: boolean }): Promise<AsyncGenerator<string>> {
  // One renamer for both, so the player finds the same parts in the model as in the playback.
  const rename = renamerFor(await pathsIn(model));
  const whole = playbackOf(machine, asked, rename);
  const opened = await openModel(model);
  if (preview) return writePage({ playback: whole, model: await modelForSharing(opened, rename), player: await readPlayer(player, whole) });
  const gone = isGone(machine, asked);
  const parts = partsOf(opened);
  const renamed = (some: DrawnPart[]) => some.map(({ path, box }) => ({ path: rename(path), box }));
  const playback = withOnly(whole, renamed(parts), renamed(parts.filter(({ path }) => !gone(path))));
  return writePage({ playback, model: await modelForSharing(opened, rename, gone), player: await readPlayer(player, playback) });
}

/** Gives the parts of a model, at `paths`, their stand-ins in order, before anything else: so each has the same one whatever you leave out. */
function renamerFor(paths: readonly string[]): Rename {
  const rename = createRenamer();
  paths.forEach(rename);
  return rename;
}

/** Says of a part, by its path, whether it stays out of the file. */
function isGone(machine: MachineToShare, asked: Asked): (path: string) => boolean {
  const out = new Set(leftOut(machine, asked));
  return (path) => isUnder(out, path);
}

/** Whether a file made as `asked` would have none of the model's parts, at `paths`, left in it. */
export const leavesNothing = (machine: MachineToShare, paths: readonly string[], asked: Asked): boolean => paths.length > 0 && paths.every(isGone(machine, asked));

/** What the page of a preview gets when a choice changes: it holds every part of its model already, those at `paths`, under the same stand-ins. */
export const previewPlayback = (machine: MachineToShare, paths: readonly string[], asked: Asked): Playback => playbackOf(machine, asked, renamerFor(paths));

/**
 * What a video of the machine is filmed from. It stays on this computer, so everything keeps its name
 * and its id: the builder's tour names steps and groups by them. The cycle and the views are always
 * there: the video's own choices say which of them it shows, and its tour what it hides.
 */
export function filmPlayback(machine: MachineToShare, { choices, cycle }: Asked): Playback {
  const { motion, look } = machine.machine;
  const shown = cyclesOut(machine, { cycle })[0];
  return { ...playbackOf(machine, { opens: null, leaveOut: [], choices }, (path) => path), cycles: undefined, motion: shown ? playedOf(cycleOf(motion!, shown.id)!) : null, views: look.views ?? [] };
}
