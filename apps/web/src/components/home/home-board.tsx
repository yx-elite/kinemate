"use client";

import { pinOf, usualOrder, type WorkspaceCard } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { motion } from "motion/react";
import { useBuildersNow } from "@/components/machine/builders-now";
import { Shelf } from "@/components/page/shelf";
import { FLUID } from "@/components/reveal";
import { usePins } from "@/hooks/use-pins";
import { HomeActions } from "./home-actions";
import { WorkspaceFolder } from "./workspace-folder";

/** Home: every workspace as a folder, the pinned ones first and then the one opened last. */
export function HomeBoard({ cards }: { cards: WorkspaceCard[] }) {
  const { isPinned } = usePins();
  const builders = useBuildersNow();
  // Put in their usual order here, so a workspace you pin glides to the front at once.
  const placed = (card: WorkspaceCard) => ({ ...card, pinned: isPinned(pinOf(card.id)) });
  return (
    <Shelf title={t("home.workspaces")} actions={<HomeActions />}>
      {/* The room between the rows is where an open folder's papers float. */}
      <ul aria-label={t("home.workspaces")} className="shelf-row gap-y-12 pt-8 sm:gap-y-16 sm:pt-12">
        {cards
          .toSorted((a, b) => usualOrder(placed(a), placed(b)))
          .map((card) => (
            <motion.li key={card.id} data-reflow="" layout="position" transition={FLUID} className="folder-place min-w-0">
              <WorkspaceFolder card={card} builders={builders?.[card.id] ?? []} />
            </motion.li>
          ))}
      </ul>
    </Shelf>
  );
}
