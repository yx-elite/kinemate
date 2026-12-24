"use client";

import type { TreeNode } from "@kinemate/schema";
import { cn } from "cn";
import { Box, Boxes, ChevronRight, Focus, Fullscreen } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { useIconHover } from "@/components/animated-icon";
import { EyeIcon } from "@/components/icons/eye";
import { EyeOffIcon } from "@/components/icons/eye-off";
import { Button, buttonVariants } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DetailsCard } from "./details-card";
import { type FastenerFacts, YesNo } from "./fasteners";
import { PanelHead } from "./panel";
import { CARD_FOOT, CARD_TITLE } from "./stage-card";
import { Tool } from "./stage-tools";

/**
 * The card of the selected part or sub-assembly, in the details panel: its name,
 * its type, how many copies of its design the machine has, and its parent assemblies in the tree.
 * A path the tree doesn't have, such as one from a link made for another revision, says so.
 * **Hide** hides it in the 3D view and keeps it selected, so **Show**, in the same place, brings it
 * back. `hidden` says whether it is hidden, also by a sub-assembly it sits in. **Show only** leaves
 * out everything else, and **Show the rest** (`only`) brings it back. **Fit** frames it on the
 * screen, from the side you look from. The three ways to look stand right under the facts, each with its word.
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
    <DetailsCard aria-label="Selected part">
      <PanelHead close="Clear the selection" onClose={onClear}>
        <Icon aria-hidden className="size-3.5 shrink-0" />
        <h2 title={found?.node.name} className={cn(CARD_TITLE, "min-w-0 flex-1 truncate")}>
          {found ? found.node.name : "Not in this revision"}
        </h2>
      </PanelHead>
      <ScrollArea fade className="min-h-0 flex-initial">
        {/* The next part's facts fade in, so they never just jump. */}
        <dl key={path} className="card-fresh grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2 gap-y-1.5 px-3 pt-0.5 pb-3 leading-4.5 text-muted-foreground">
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
                <Link href={materialHref} className={buttonVariants({ variant: "link", size: "sm", className: "-ml-2 gap-0.5 text-(length:--fs-row) text-foreground" })}>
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
      </ScrollArea>
      {found && (
        <div className={CARD_FOOT}>
          <Tool label={hidden ? "Show" : "Hide"} shortcut="hide" render={<Button variant="raised" size="sm" className="flex-1" onClick={onHide} {...hideHover} />}>
            <HideIcon ref={eyeRef} size={16} />
            {hidden ? "Show" : "Hide"}
          </Tool>
          {/* While it shows alone, the button takes the main button's colours, so you see the mode is on. */}
          <Tool label={only ? "Show the rest" : "Show only"} shortcut="showOnly" render={<Button variant={only ? "default" : "raised"} size="sm" className="flex-1" aria-pressed={only} onClick={onOnly} />}>
            <Focus />
            {only ? "Show the rest" : "Show only"}
          </Tool>
          <Tool label="Fit to screen" shortcut="fit" render={<Button variant="raised" size="sm" className="flex-1" disabled={hidden} onClick={onFit} />}>
            <Fullscreen />
            Fit
          </Tool>
        </div>
      )}
    </DetailsCard>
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
