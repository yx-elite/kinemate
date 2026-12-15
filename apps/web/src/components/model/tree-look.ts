import { useMemo } from "react";
import { useKept } from "@/hooks/use-kept";

/** The parts tree card on a desk: how wide it may be. */
export const TREE_WIDTH = { least: 240, start: 288, most: 640 };
/** How the card looks: its width, and whether it is folded down to its title. */
export type TreeLook = { width: number; shut: boolean };

const KEPT = "km-parts-tree";

const sized = (width: unknown) => Math.min(TREE_WIDTH.most, Math.max(TREE_WIDTH.least, Math.round(Number(width)) || TREE_WIDTH.start));

function parsed(text: string | null, shut: boolean): TreeLook {
  try {
    const kept = JSON.parse(text ?? "{}") as Partial<TreeLook>;
    return { width: sized(kept.width), shut: kept.shut ?? shut };
  } catch {
    return { width: TREE_WIDTH.start, shut };
  }
}

/**
 * How you left the parts tree card on this browser, and a way to change it. Everything that uses
 * it sees the same look: the card itself, and the 3D view that frames the model beside it. The
 * first HTML shows the card as new. On a page beside Model (`page`), the card is kept apart and
 * starts folded to its title, so the machine keeps the stage until you open it.
 */
export function useTreeLook(page?: string): [TreeLook, (next: Partial<TreeLook>) => void] {
  const [kept, keep] = useKept(page ? `${KEPT}-${page}` : KEPT);
  const look = useMemo(() => parsed(kept, page !== undefined), [kept, page]);
  return [look, (next) => keep(JSON.stringify({ ...look, ...next, width: sized(next.width ?? look.width) }))];
}
