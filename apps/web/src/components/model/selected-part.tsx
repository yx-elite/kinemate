"use client";

import type { TreeNode } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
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
import { PanelHead, usePanel } from "./panel";
import { CARD_FOOT, CARD_TITLE } from "./stage-card";
import { Tool } from "./stage-tools";
import { designName } from "./tree-rows";

/**
 * The card of the selected part or sub-assembly, in the details panel: its name,
 * its type, how many copies of its design the machine has, and its parent assemblies in the tree.
 * A path the tree doesn't have, such as one from a link made for another revision, says so.
 * **Hide** hides it in the 3D view and keeps it selected, so **Show**, in the same place, brings it
 * back. `hidden` says whether it is hidden, also by a sub-assembly it sits in. **Show only** leaves
 * out everything else, and **Show the rest** (`only`) brings it back. **Fit** frames it on the
 * screen, from the side you look from. The three ways to look stand right under the facts, each with its word.
 * **Select all** beside its copies selects every one of them.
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
  onCopies,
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
  onCopies: () => void;
  onHide: () => void;
  onOnly: () => void;
  onFit: () => void;
  onClear: () => void;
}) {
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
    <DetailsCard aria-label={t("model.part.name")}>
      <PanelHead close={t("model.part.unselect")} onClose={onClear}>
        <Icon aria-hidden className="size-3.5 shrink-0" />
        <h2 data-says={found?.node.name} className={cn(CARD_TITLE, "min-w-0 flex-1 truncate")}>
          {found ? found.node.name : t("model.part.notHere")}
        </h2>
      </PanelHead>
      <ScrollArea fade className="min-h-0 flex-initial">
        {/* The next part's facts fade in, so they never just jump. */}
        <dl key={path} className="card-fresh grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2 gap-y-1.5 px-3 pt-0.5 pb-3 leading-4.5 text-muted-foreground">
          {found ? (
            <>
              <dt>{t("model.part.type")}</dt>
              <dd className="text-foreground">{found.node.kind === "assembly" ? t("model.part.typeAssembly", { count: found.inside }) : t("model.part.typePart")}</dd>
              <dt>{t("model.part.copies")}</dt>
              <dd className="flex items-center justify-between gap-3 text-foreground">
                {found.copies === 1 ? t("model.part.onlyOne") : t("model.part.oneOf", { all: found.copies })}
                {found.copies > 1 && (
                  <Tool label={t("shortcuts.names.selectCopies")} shortcut="selectCopies" render={<Button variant="link" size="sm" className="-my-[5px] text-(length:--fs-row) text-foreground" onClick={onCopies} />}>
                    {t("model.part.selectAll")}
                  </Tool>
                )}
              </dd>
              {fastener && found.node.kind === "part" && (
                <>
                  <dt>{t("model.part.fastener")}</dt>
                  <dd className="text-foreground">{onMark ? <FastenerAnswer key={path} facts={fastener} onMark={onMark} /> : fastenerWords(fastener)}</dd>
                </>
              )}
              {found.above && (
                <>
                  <dt>{t("model.part.parent")}</dt>
                  <dd className="break-words text-foreground">{found.above.replaceAll("/", " › ")}</dd>
                </>
              )}
              <MaterialRow href={materialHref} />
            </>
          ) : (
            <>
              <dt>{t("model.part.path")}</dt>
              <dd className="break-words text-foreground">{path}</dd>
              <dd className="col-span-2">{t("model.part.notHereDetail", { revision })}</dd>
            </>
          )}
        </dl>
      </ScrollArea>
      {found && <Looks hidden={hidden} only={only} onHide={onHide} onOnly={onOnly} onFit={onFit} />}
    </DetailsCard>
  );
}

/** The row of the facts that leads to the material, on the Look page. The button is 28 px in a line of 18, so its words stand level with the name before it. */
function MaterialRow({ href, atEnd }: { href: string; atEnd?: boolean }) {
  return (
    <>
      <dt>{t("model.part.material")}</dt>
      <dd className={cn("-my-[5px]", atEnd && "justify-self-end")}>
        <Link href={href} className={cn(buttonVariants({ variant: "link", size: "sm" }), "gap-0.5 text-(length:--fs-row) text-foreground", atEnd ? "-mr-2.5 pr-1" : "-ml-2")}>
          {t("model.part.openInLook")}
          <ChevronRight className="text-muted-foreground" />
        </Link>
      </dd>
    </>
  );
}

/** The foot of the card: the three ways to look at what is selected. */
function Looks({ hidden, only, onHide, onOnly, onFit }: { hidden: boolean; only: boolean; onHide: () => void; onOnly: () => void; onFit: () => void }) {
  const { ref: eyeRef, hover: hideHover } = useIconHover();
  const HideIcon = hidden ? EyeIcon : EyeOffIcon;
  const hideWords = t(hidden ? "model.show.show" : "model.show.hide");
  const onlyWords = t(only ? "model.show.rest" : "model.show.only");
  return (
    <div className={CARD_FOOT}>
      <Tool label={hideWords} shortcut="hide" render={<Button variant="raised" size="sm" className="flex-1" onClick={onHide} {...hideHover} />}>
        <HideIcon ref={eyeRef} size={16} />
        {hideWords}
      </Tool>
      {/* While it shows alone, the button takes the main button's colours, so you see the mode is on. */}
      <Tool label={onlyWords} shortcut="showOnly" render={<Button variant={only ? "default" : "raised"} size="sm" className="flex-1" aria-pressed={only} onClick={onOnly} />}>
        <Focus />
        {onlyWords}
      </Tool>
      <Tool label={t("shortcuts.names.fit")} shortcut="fit" render={<Button variant="raised" size="sm" className="flex-1" disabled={hidden} onClick={onFit} />}>
        <Fullscreen />
        {t("model.part.fit")}
      </Tool>
    </div>
  );
}

/** The most names the card of several parts lists. */
const NAMES = 100;

/**
 * The card of several selected parts and sub-assemblies: how many parts they are, as `title`, their names, numbered, each once
 * with how many copies of it are selected, and only what works for all of them. `fasteners` says of each
 * whether it is a fastener, where the builder can answer for all.
 */
export function SelectedParts({
  nodes,
  paths,
  title,
  materialHref,
  fasteners,
  onMark,
  onClear,
  ...looks
}: {
  nodes: TreeNode[];
  paths: readonly string[];
  title: string;
  materialHref: string;
  fasteners?: readonly FastenerFacts[];
  onMark: (fastener: boolean) => Promise<unknown>;
  onClear: () => void;
} & Parameters<typeof Looks>[0]) {
  // On a side the list takes the room the panel has. A floating card stays small, so the machine stays in sight.
  const docked = usePanel().side !== null;
  const names = useMemo(() => {
    const chosen = new Set(paths);
    const counts = new Map<string, { name: string; count: number }>();
    for (const { path, design, name } of nodes) {
      if (!chosen.has(path)) continue;
      const known = counts.get(design);
      counts.set(design, { name: designName(name), count: (known?.count ?? 0) + 1 });
    }
    return [...counts].map(([design, one]) => ({ design, ...one }));
  }, [nodes, paths]);
  // One line more than fits is shown, not counted.
  const listed = names.length > NAMES + 1 ? names.slice(0, NAMES) : names;
  // An answer shows once it is the same for all.
  const answers = new Set(fasteners?.map((one) => (one.found === "maybe" && one.marked === null ? null : one.fastener)));
  return (
    <DetailsCard aria-label={t("model.part.names")}>
      <PanelHead close={t("model.part.unselect")} onClose={onClear}>
        <Boxes aria-hidden className="size-3.5 shrink-0" />
        <h2 className={cn(CARD_TITLE, "min-w-0 flex-1 truncate")}>{title}</h2>
      </PanelHead>
      {/* The list scrolls by itself, so the facts under it stay in sight, their answers at the end as the amounts are. The numbers' column is as wide as the last one, so every name starts on one line. */}
      <ScrollArea fade className={cn("min-h-0 flex-initial", !docked && "max-h-60")}>
        <ol className="flex flex-col gap-y-1.5 px-3 pt-0.5 pb-3 leading-4.5 text-foreground">
          {listed.map(({ design, name, count }, at) => (
            <li key={design} data-says={name} className="flex gap-2">
              <span className="shrink-0 text-right text-muted-foreground tabular-nums" style={{ width: `${String(listed.length).length}ch` }}>
                {at + 1}
              </span>
              <span className="min-w-0 flex-1 truncate">{name}</span>
              {count > 1 && <span className="shrink-0 text-muted-foreground tabular-nums">×{numberText(count)}</span>}
            </li>
          ))}
          {names.length > listed.length && <li className="text-muted-foreground">{t("model.part.more", { count: names.length - listed.length })}</li>}
        </ol>
      </ScrollArea>
      <dl className="grid shrink-0 grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-2.5 px-3 pt-1 pb-3 leading-4.5 text-muted-foreground">
        {fasteners && (
          <>
            <dt>{t("model.part.fasteners")}</dt>
            <dd className="justify-self-end text-foreground">
              <YesNo key={paths.join()} label={t("model.fasteners.askThese")} fastener={answers.size === 1 ? [...answers][0] : null} onMark={onMark} className="-my-[5px]" />
            </dd>
          </>
        )}
        <MaterialRow href={materialHref} atEnd />
      </dl>
      <Looks {...looks} />
    </DetailsCard>
  );
}

/** Whether a part is a fastener, in words, and who said so. */
function fastenerWords({ fastener, marked, found }: FastenerFacts): string {
  if (marked !== null) return t(fastener ? "model.part.yesBuilder" : "model.part.noBuilder");
  if (found === "maybe") return t("model.part.maybe");
  return t(fastener ? "model.part.yesByName" : "model.fasteners.no");
}

/**
 * Yes and No for the builder. It overlaps the rows above and below by 4 px, so the row keeps its
 * height. One per part, so a pick still saving never shows on the next part you select.
 */
function FastenerAnswer({ facts, onMark }: { facts: FastenerFacts; onMark: (fastener: boolean) => Promise<unknown> }) {
  return <YesNo label={t("model.fasteners.askThis")} fastener={facts.found === "maybe" && facts.marked === null ? null : facts.fastener} onMark={onMark} className="-my-[5px]" />;
}
