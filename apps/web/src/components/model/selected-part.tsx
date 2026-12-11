"use client";

import type { TreeNode } from "@kinemate/schema";
import { Box, Boxes, Focus, Fullscreen } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { useIconHover } from "@/components/animated-icon";
import { EyeIcon } from "@/components/icons/eye";
import { EyeOffIcon } from "@/components/icons/eye-off";
import { PaletteIcon } from "@/components/icons/palette";
import { XIcon } from "@/components/icons/x";
import { Button, buttonVariants } from "@/components/ui/button";
import type { FastenerFacts } from "./fasteners";
import { CARD_TITLE_ROW } from "./stage-card";
import { Tool } from "./stage-tools";

/**
 * The card of the selected part or sub-assembly, floating on the right of the stage: its name,
 * its type, how many copies of its design the machine has, and its parent assemblies in the tree.
 * A path the tree doesn't have, such as one from a link made for another revision, says so.
 * **Hide** hides it in the 3D view and keeps it selected, so **Show**, in the same place, brings it
 * back. `hidden` says whether it is hidden, also by a sub-assembly it sits in. **Show only** leaves
 * out everything else, and **Show the rest** (`only`) brings it back. **Fit** frames it on the
 * screen, from the side you look from. **Material** opens the Look page on its material. The three
 * ways to look are icons, their names in their tooltips. A part says whether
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
  onMark?: (fastener: boolean) => void;
  onHide: () => void;
  onOnly: () => void;
  onFit: () => void;
  onClear: () => void;
}) {
  const { ref: paletteRef, hover: materialHover } = useIconHover();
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
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 border-t px-3 py-2.5 text-muted-foreground">
        {found ? (
          <>
            <dt>Type</dt>
            <dd className="text-foreground">{found.node.kind === "assembly" ? `Sub-assembly of ${found.inside.toLocaleString("en")} ${found.inside === 1 ? "part" : "parts"}` : "Part"}</dd>
            <dt>Copies</dt>
            <dd className="text-foreground">{found.copies === 1 ? "The only one" : `One of ${found.copies.toLocaleString("en")}`}</dd>
            {fastener && found.node.kind === "part" && (
              <>
                <dt>Fastener</dt>
                <dd className="text-foreground">{onMark ? <FastenerAnswer facts={fastener} onMark={onMark} /> : fastenerWords(fastener)}</dd>
              </>
            )}
            {found.above && (
              <>
                <dt>Parent</dt>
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
      {/* The usual next step after choosing a part, the Look page open on its material, then the ways to look at it. */}
      {found && (
        <div className="flex gap-1.5 border-t p-2">
          <Link href={materialHref} className={buttonVariants({ variant: "raised", size: "sm", className: "flex-1 pl-2.5" })} {...materialHover}>
            <PaletteIcon ref={paletteRef} size={16} />
            Material
          </Link>
          <Tool label={hidden ? "Show" : "Hide"} keys={["H", "H"]} render={<Button variant="raised" size="icon-sm" onClick={onHide} {...hideHover} />}>
            <HideIcon ref={eyeRef} size={16} />
          </Tool>
          {/* While it shows alone, the button takes the main button's colours, so you see the mode is on. */}
          <Tool label={only ? "Show the rest" : "Show only this"} keys={["I", "I"]} render={<Button variant={only ? "default" : "raised"} size="icon-sm" aria-pressed={only} onClick={onOnly} />}>
            <Focus size={16} />
          </Tool>
          <Tool label="Fit to screen" keys={["F", "F"]} render={<Button variant="raised" size="icon-sm" disabled={hidden} onClick={onFit} />}>
            <Fullscreen size={16} />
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

/** Yes and No for the builder, the current answer pressed. A maybe nobody answered has neither. The first word lines up with the words above it. */
function FastenerAnswer({ facts, onMark }: { facts: FastenerFacts; onMark: (fastener: boolean) => void }) {
  const answer = facts.found === "maybe" && facts.marked === null ? null : facts.fastener;
  return (
    <div role="group" aria-label="Is it a fastener" className="-my-1 -ml-2.5 flex gap-1">
      {([true, false] as const).map((value) => (
        <Button key={String(value)} variant="quiet" size="sm" aria-pressed={answer === value} onClick={() => onMark(value)}>
          {value ? "Yes" : "No"}
        </Button>
      ))}
    </div>
  );
}
