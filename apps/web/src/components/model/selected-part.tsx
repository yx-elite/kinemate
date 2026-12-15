"use client";

import type { TreeNode } from "@kinemate/schema";
import { Box, Boxes, ChevronRight, Focus, Fullscreen } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { useIconHover } from "@/components/animated-icon";
import { EyeIcon } from "@/components/icons/eye";
import { EyeOffIcon } from "@/components/icons/eye-off";
import { XIcon } from "@/components/icons/x";
import { Button, buttonVariants } from "@/components/ui/button";
import { type FastenerFacts, YesNo } from "./fasteners";
import { CARD_TITLE_ROW } from "./stage-card";
import { Tool } from "./stage-tools";

/**
 * The card of the selected part or sub-assembly, floating on the right of the stage: its name,
 * its type, how many copies of its design the machine has, and its parent assemblies in the tree.
 * A path the tree doesn't have, such as one from a link made for another revision, says so.
 * **Hide** hides it in the 3D view and keeps it selected, so **Show**, in the same place, brings it
 * back. `hidden` says whether it is hidden, also by a sub-assembly it sits in. **Show only** leaves
 * out everything else, and **Show the rest** (`only`) brings it back. **Fit** frames it on the
 * screen, from the side you look from. The three ways to look stand at the foot, each with its word.
 * Its material is a row of the facts, as **Open in Look** leaves this page. A part says whether
 * it is a fastener, once the fasteners are known, and in the builder's window `onMark` answers it.
 */
export function SelectedPart({
  nodes,
  path,
  revision,
  materialHref,
  hidden,
  only,
  fastener,
  onMark,
  onHide,
  onOnly,
  onFit,
  onClear,
}: {
  nodes: TreeNode[];
  path: string;
  revision: string;
  materialHref: string;
  hidden: boolean;
  only: boolean;
  fastener?: FastenerFacts;
  onMark?: (fastener: boolean) => Promise<unknown>;
  onHide: () => void;
  onOnly: () => void;
  onFit: () => void;
  onClear: () => void;
}) {
  const { ref: eyeRef, hover: hideHover } = useIconHover();
  const HideIcon = hidden ? EyeIcon : EyeOffIcon;
  const found = useMemo(() => {
    const node = nodes.find((candidate) => candidate.path === path);
    if (!node) return null;
    const under = `${path}/`;
    return {
      node,
      copies: nodes.filter((candidate) => candidate.design === node.design).length,
      inside: nodes.filter((candidate) => candidate.kind === "part" && candidate.path.startsWith(under)).length,
      // Its parents: the names above it, from the top down.
      above: node.parent ?? "",
    };
  }, [nodes, path]);
  const Icon = found?.node.kind === "assembly" ? Boxes : Box;
  return (
    <section aria-label="Selected part" className="menu absolute top-15 right-3 flex w-72 max-w-[calc(100%-1.5rem)] flex-col p-0 text-[13px] max-md:top-14">
      <div className={CARD_TITLE_ROW}>
        <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <h2 title={found?.node.name} className="truncate text-sm font-semibold">
          {found ? found.node.name : "Not in this revision"}
        </h2>
        <Button variant="quiet" size="icon-sm" aria-label="Clear the selection" className="ml-auto" onClick={onClear}>
          <XIcon size={16} />
        </Button>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 px-3 pt-0.5 pb-2.5 text-muted-foreground">
        {found ? (
          <>
            <dt>Type</dt>
            <dd className="text-foreground">{found.node.kind === "assembly" ? `Sub-assembly of ${found.inside.toLocaleString("en")} ${found.inside === 1 ? "part" : "parts"}` : "Part"}</dd>
            <dt>Copies</dt>
            <dd className="text-foreground">{found.copies === 1 ? "The only one" : `One of ${found.copies.toLocaleString("en")}`}</dd>
            {fastener && found.node.kind === "part" && (
              <>
                <dt>Fastener</dt>
                <dd className="text-foreground">{onMark ? <FastenerAnswer key={path} facts={fastener} onMark={onMark} /> : fastenerWords(fastener)}</dd>
              </>
            )}
            {found.above && (
              <>
                <dt>Parent</dt>
                <dd className="break-words text-foreground">{found.above.replaceAll("/", " › ")}</dd>
              </>
            )}
            <dt>Material</dt>
            <dd className="-my-1">
              <Link href={materialHref} className={buttonVariants({ variant: "link", size: "sm", className: "-ml-2.5 gap-0.5 text-foreground" })}>
                Open in Look
                <ChevronRight className="text-muted-foreground" />
              </Link>
            </dd>
          </>
        ) : (
          <>
            <dt>Path</dt>
            <dd className="break-words text-foreground">{path}</dd>
            <dd className="col-span-2">{revision} has no part with this path. It may be from another revision.</dd>
          </>
        )}
      </dl>
      {found && (
        <div className="flex gap-1.5 border-t p-2">
          <Tool label={hidden ? "Show" : "Hide"} keys={["H", "H"]} render={<Button variant="raised" size="sm" className="flex-1" onClick={onHide} {...hideHover} />}>
            <HideIcon ref={eyeRef} size={16} />
            {hidden ? "Show" : "Hide"}
          </Tool>
          {/* While it shows alone, the button takes the main button's colours, so you see the mode is on. */}
          <Tool label={only ? "Show the rest" : "Show only"} keys={["I", "I"]} render={<Button variant={only ? "default" : "raised"} size="sm" className="flex-1" aria-pressed={only} onClick={onOnly} />}>
            <Focus size={16} />
            {only ? "Show the rest" : "Show only"}
          </Tool>
          <Tool label="Fit to screen" keys={["F", "F"]} render={<Button variant="raised" size="sm" className="flex-1" disabled={hidden} onClick={onFit} />}>
            <Fullscreen size={16} />
            Fit
          </Tool>
        </div>
      )}
    </section>
  );
}

/** Whether a part is a fastener, in words, and who said so. */
function fastenerWords({ fastener, marked, found }: FastenerFacts): string {
  if (marked !== null) return `${fastener ? "Yes" : "No"}, the builder said`;
  if (found === "maybe") return "Maybe, not checked yet";
  return fastener ? "Yes, by its name" : "No";
}

/**
 * Yes and No for the builder. It overlaps the rows above and below by 4 px, so the row keeps its
 * height. One per part, so a pick still saving never shows on the next part you select.
 */
function FastenerAnswer({ facts, onMark }: { facts: FastenerFacts; onMark: (fastener: boolean) => Promise<unknown> }) {
  return <YesNo label="Is it a fastener" fastener={facts.found === "maybe" && facts.marked === null ? null : facts.fastener} onMark={onMark} className="-my-1" />;
}
