"use client";

import type { TreeNode } from "@kinemate/schema";
import { Box, Boxes } from "lucide-react";
import { useMemo } from "react";
import { XIcon } from "@/components/icons/x";
import { Button } from "@/components/ui/button";

/**
 * The card of the selected part or sub-assembly, floating on the right of the stage: its name,
 * what it is, how many copies of its design the machine has, and where it sits in the tree. A path
 * the tree doesn't have, such as one from a link made for another revision, says so.
 */
export function SelectedPart({ nodes, path, revision, onClear }: { nodes: TreeNode[]; path: string; revision: string; onClear: () => void }) {
  const found = useMemo(() => {
    const node = nodes.find((candidate) => candidate.path === path);
    if (!node) return null;
    const under = `${path}/`;
    return {
      node,
      copies: nodes.filter((candidate) => candidate.design === node.design).length,
      inside: nodes.filter((candidate) => candidate.kind === "part" && candidate.path.startsWith(under)).length,
      // Where it sits: the names above it, from the top down.
      above: path.slice(0, Math.max(0, path.length - node.name.length - 1)),
    };
  }, [nodes, path]);
  const Icon = found?.node.kind === "assembly" ? Boxes : Box;
  return (
    <section aria-label="Selected part" className="menu absolute top-15 right-3 flex w-72 max-w-[calc(100%-1.5rem)] flex-col p-0 text-[13px] max-md:top-14">
      <div className="flex h-9 items-center gap-2 pr-1 pl-3">
        <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <h2 title={found?.node.name} className="truncate text-sm font-semibold">
          {found ? found.node.name : "Not in this revision"}
        </h2>
        <Button variant="quiet" size="icon-sm" aria-label="Clear the selection" className="ml-auto" onClick={onClear}>
          <XIcon size={16} />
        </Button>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 border-t px-3 py-2.5 text-muted-foreground">
        {found ? (
          <>
            <dt>Kind</dt>
            <dd className="text-foreground">{found.node.kind === "assembly" ? `Sub-assembly of ${found.inside.toLocaleString("en")} ${found.inside === 1 ? "part" : "parts"}` : "Part"}</dd>
            <dt>Copies</dt>
            <dd className="text-foreground">{found.copies === 1 ? "The only one" : `One of ${found.copies.toLocaleString("en")}`}</dd>
            {found.above && (
              <>
                <dt>Inside</dt>
                <dd className="break-words text-foreground">{found.above.replaceAll("/", " › ")}</dd>
              </>
            )}
          </>
        ) : (
          <>
            <dt>Path</dt>
            <dd className="break-words text-foreground">{path}</dd>
            <dd className="col-span-2">{revision} has no part with this path. It may be from another revision.</dd>
          </>
        )}
      </dl>
    </section>
  );
}
