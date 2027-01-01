import { t } from "@kinemate/words";
import { drawn } from "@/lib/drawn";
import { pathPieces } from "@/lib/path-pieces";

/**
 * "Saved in" and the whole path of a folder, on one line. Where it doesn't fit, its middle gives way, so you still read where it
 * starts and the folder itself, and the whole path shows when you point at it.
 */
export function SavedIn({ folder }: { folder: string }) {
  const { start, middle, end } = pathPieces(folder);
  return (
    <span data-says={folder} className="relative min-w-0">
      {/* What you select and copy, and what a screen reader reads: one whole line, unseen under the pieces. A copy of the pieces breaks between them. */}
      <span className="absolute inset-0 overflow-hidden whitespace-pre text-transparent forced-color-adjust-none selection:bg-[color-mix(in_srgb,Highlight_40%,transparent)] selection:text-transparent">{t("shell.newWorkspace.savedIn", { folder })}</span>
      <span aria-hidden className="pointer-events-none relative flex whitespace-pre select-none">
        {drawn("shell.newWorkspace.savedIn", {
          folder: (
            <span className="flex min-w-0">
              <span className="shrink-0">{start}</span>
              {/* It gives way down to its "…", and only then the folder's own name does. */}
              {middle && <span className="min-w-[1.25em] shrink-[1000000] truncate">{middle}</span>}
              <span className="truncate">{end}</span>
            </span>
          ),
        })}
      </span>
    </span>
  );
}
