import { modelForSharing } from "./model.ts";
import { writePage } from "./page.ts";
import { type Asked, leftOut, type MachineToShare, playbackOf } from "./playback.ts";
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
  const leaveOut = preview ? () => false : leftOut(machine, asked.choices);
  // What is not in the file needs no hiding either.
  const playback = { ...whole, hidden: whole.hidden.length > 0 ? machine.fasteners.filter((path) => !leaveOut(path)).map(rename) : [] };
  return writePage({ playback, model: await modelForSharing(model, rename, leaveOut), player: await readPlayer(player, playback) });
}

/** What the page of a preview gets when a choice changes: it holds every part already, under the same stand-ins. */
export const previewPlayback = (machine: MachineToShare, asked: Asked) => playbackOf(machine, asked, createRenamer());
