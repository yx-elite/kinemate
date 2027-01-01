import type { MouseEvent } from "react";
import { drawn } from "@/lib/drawn";
import { pathPieces } from "@/lib/path-pieces";

/** Marks the whole path as you press anywhere on its line. `select-all` alone still gives Chromium a piece of it as you drag. */
function takePath(event: MouseEvent<HTMLElement>) {
  if (event.button !== 0) return;
  event.preventDefault();
  // A field you typed in would keep the copy for itself.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  getSelection()?.selectAllChildren(event.currentTarget.firstElementChild!);
}

/**
 * "Saved in" and the whole path of a folder, on one line. Where it doesn't fit, its middle gives way, so you still read where it
 * starts and the folder itself, and the whole path shows when you point at it.
 */
export function SavedIn({ folder }: { folder: string }) {
  const { start, middle, end } = pathPieces(folder);
  return (
    <span data-says={folder} className="relative min-w-0">
      {/*
        What you select and copy, and what a screen reader reads: one whole line, unseen under the pieces. A copy of the pieces breaks
        between them. Once the middle gave way, its letters stand elsewhere than those you see, so you only ever take the whole path.
      */}
      <span onMouseDown={takePath} className="absolute inset-0 overflow-clip whitespace-pre text-transparent forced-color-adjust-none selection:bg-[color-mix(in_srgb,Highlight_40%,transparent)] selection:text-transparent">
        {drawn("shell.newWorkspace.savedIn", { folder: <span className="select-all">{folder}</span> })}
      </span>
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
