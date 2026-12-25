import { isUnder, type Playback, playedOf, type ShareChoices } from "@kinemate/schema";
import { type DrawnPart, modelForSharing, openModel, partsOf, pathsIn } from "./model.ts";
import { writePage } from "./page.ts";
import { type Asked, leftOut, type MachineToShare, playbackOf, withOnly } from "./playback.ts";
import { readPlayer } from "./read-player.ts";
import { createRenamer } from "./renamer.ts";

/**
 * A machine as one offline HTML page, piece by piece, as `asked`. `model` is its model file as
 * Kinemate packed it, and `player` the folder of the built player. A `preview` keeps every part in
 * the model, so any choice can show later without a new page.
 */
export async function shareMachine({ machine, model, asked, player, preview = false }: { machine: MachineToShare; model: Uint8Array; asked: Asked; player: string; preview?: boolean }): Promise<AsyncGenerator<string>> {
  // One renamer for both, so the player finds the same parts in the model as in the playback.
  const rename = createRenamer();
  const whole = playbackOf(machine, asked, rename);
  const opened = await openModel(model);
  if (preview) return writePage({ playback: whole, model: await modelForSharing(opened, rename), player: await readPlayer(player, whole) });
  const gone = isGone(machine, asked.choices);
  const parts = partsOf(opened);
  const renamed = (some: DrawnPart[]) => some.map(({ path, box }) => ({ path: rename(path), box }));
  const playback = withOnly(whole, renamed(parts), renamed(parts.filter(({ path }) => !gone(path))));
  return writePage({ playback, model: await modelForSharing(opened, rename, gone), player: await readPlayer(player, playback) });
}

/** Says of a part, by its path, whether it stays out of the file with these `choices`. */
function isGone(machine: MachineToShare, choices: Pick<ShareChoices, "fasteners" | "hiddenParts">): (path: string) => boolean {
  const out = new Set(leftOut(machine, choices));
  return (path) => isUnder(out, path);
}

/** Whether the main tour hides a part of `model` in the whole tour, and whether these `choices` leave none of its parts for a file. */
export async function whatIsLeft(machine: MachineToShare, model: Uint8Array, choices: ShareChoices): Promise<{ hides: boolean; empty: boolean }> {
  const paths = await pathsIn(model);
  return { hides: paths.some(isGone(machine, { fasteners: true, hiddenParts: false })), empty: paths.length > 0 && paths.every(isGone(machine, choices)) };
}

/** What the page of a preview gets when a choice changes: it holds every part already, under the same stand-ins. */
export const previewPlayback = (machine: MachineToShare, asked: Asked) => playbackOf(machine, asked, createRenamer());

/**
 * What a video of the machine is filmed from. It stays on this computer, so everything keeps its name
 * and its id: the builder's tour names steps and groups by them. The cycle and the views are always
 * there: the video's own choices say which of them it shows, and its tour what it hides.
 */
export function filmPlayback(machine: MachineToShare, { choices }: Asked): Playback {
  const { motion, look } = machine.machine;
  return { ...playbackOf(machine, { opens: null, choices: { ...choices, hiddenParts: true } }, (path) => path), motion: motion && playedOf(motion), views: look.views ?? [] };
}
