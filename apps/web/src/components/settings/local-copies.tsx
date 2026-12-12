import type { LocalCopies } from "@kinemate/workspace";
import { ClearRow } from "@/components/settings/clear-row";
import { fileSize } from "@/lib/file-size";

/** How much disk this computer's local copies use, and a quiet action to clear them. */
export function LocalCopiesRow({ copies }: { copies: LocalCopies }) {
  const steps = `${copies.steps} STEP ${copies.steps === 1 ? "file" : "files"}`;
  return (
    <ClearRow
      label="Local copies"
      description="Kept on this disk so processing is fast. Safe to clear: Kinemate makes them again."
      action="Clear local copies"
      ask="Clear the local copies?"
      warning="Kinemate deletes this computer's copies of your STEP files and their fast reopen copies. The workspaces keep their own. The next processing copies the STEP file again and reads it from the start, so it takes longer once."
      route="local-copies"
      cleared="Local copies cleared"
      empty={copies.bytes === 0}
    >
      <p>{copies.bytes === 0 ? "Empty" : `${steps} · ${fileSize(copies.bytes)}`}</p>
      <code className="pane max-w-full px-2.5 py-1.5 font-mono text-[13px] break-all">{copies.folder}</code>
    </ClearRow>
  );
}
