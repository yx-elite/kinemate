"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { ModuleCard } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Info } from "lucide-react";
import { createContext, type ReactNode, use, useState } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Dialog, DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useKeptWidth } from "@/hooks/use-kept-width";
import { TAKES_ROOM } from "@/hooks/use-reflow";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { useWindowFrom } from "@/hooks/use-roomy";
import { useWindowKeys } from "@/hooks/use-window-keys";
import { GLIDE, lessMotion } from "@/lib/glide";
import { ModuleDetails } from "./module-details";

/** The workspace of a module on a board. `folder` is the folder it is in, written for people, such as "~/Documents". */
export type BoardWorkspace = { id: string; name: string; path: string; folder: string };
export type BoardModule = { workspace: BoardWorkspace; module: ModuleCard };

const keyOf = ({ workspace, module }: BoardModule) => `${workspace.id}/${module.id}`;

type BoardState = {
  /** The module the board is on: the one whose details show, or the one the Showroom shows. */
  chosen: BoardModule | null;
  choose: (thing: BoardModule) => void;
  /** Whether the details of this module show. */
  isShown: (thing: BoardModule) => boolean;
  /** Shows a module's details, or puts them away when they show already. */
  toggleDetails: (thing: BoardModule) => void;
};
const BoardContext = createContext<BoardState | null>(null);
export function useBoard(): BoardState {
  const board = use(BoardContext);
  if (!board) throw new Error("useBoard needs <Board> above it");
  return board;
}

/** From this width of the window the details have a place of their own beside the list. */
const DOCKED_FROM = 1180;
const WIDTH = { least: 300, start: 340, most: 480 };

type Props = {
  /** Every module of the board, in the order they show. */
  modules: BoardModule[];
  /** One machine shows big, so the details leave out its picture and its cycle. */
  showroom?: boolean;
  children: ReactNode;
};

/**
 * A page of modules, with the details of one beside it when you ask for them. In a narrow window they come up over the
 * page instead, from below on a phone. Escape puts them away.
 */
export function Board({ modules, showroom = false, children }: Props) {
  const [key, setKey] = useState<string>();
  const [open, setOpen] = useState(false);
  // While the details glide away they still show, and go once they are out of sight.
  const [present, setPresent] = useState(false);
  const hasRoom = useWindowFrom(DOCKED_FROM);
  const [width, setWidth] = useKeptWidth("km-details-width", WIDTH);
  const { edge, dragging } = useResizeEdge({ label: t("workspace.details.resize"), side: "left", width, least: WIDTH.least, most: WIDTH.most, onWidth: setWidth, onReset: () => setWidth(WIDTH.start) });
  const chosen = modules.find((thing) => keyOf(thing) === key) ?? modules[0] ?? null;
  const isShown = (thing: BoardModule) => open && chosen !== null && keyOf(thing) === keyOf(chosen);
  const choose = (thing: BoardModule) => setKey(keyOf(thing));
  const close = () => {
    setOpen(false);
    // Nothing glides away then, so nothing says when it is out of sight.
    if (lessMotion() || !hasRoom) setPresent(false);
  };
  const toggleDetails = (thing: BoardModule) => {
    if (isShown(thing)) return close();
    choose(thing);
    setOpen(true);
    setPresent(true);
  };
  useWindowKeys((event) => {
    if (event.key === "Escape" && !event.defaultPrevented && hasRoom && open && !(event.target as HTMLElement).closest?.("[role=menu], [role=dialog]")) close();
  });
  const state: BoardState = { chosen, choose, isShown, toggleDetails };
  const details = chosen && <ModuleDetails key={keyOf(chosen)} {...chosen} bare={showroom} onClose={close} />;
  return (
    <BoardContext value={state}>
      <div className="flex min-h-0 max-md:min-h-[calc(100%-var(--spacing-band))] md:h-full">
        <div className="relative min-w-0 flex-1">{showroom ? children : <ScrollArea className="md:h-full">{children}</ScrollArea>}</div>
        {chosen && open && (
          <div className="relative z-20 w-0 shrink-0 max-[1179px]:hidden">
            <div {...edge} className="pull-edge focus-ring absolute inset-y-0 -left-1.5 w-3" />
          </div>
        )}
        {chosen && (
          <aside
            aria-label={t("workspace.details.name")}
            {...TAKES_ROOM}
            inert={!open}
            style={{ width: open ? width : 0 }}
            onTransitionEnd={(event) => event.target === event.currentTarget && !open && setPresent(false)}
            className={cn("relative shrink-0 overflow-hidden transition-[width] max-[1179px]:hidden", GLIDE, dragging && "transition-none")}
          >
            {/* It keeps its width and hangs on the left edge, so it slides out whole. */}
            <div style={{ width }} className="absolute inset-y-0 left-0 border-l bg-panel">
              {hasRoom && present && details}
            </div>
          </aside>
        )}
      </div>
      <Dialog open={open && !hasRoom && chosen !== null} onOpenChange={close}>
        <DialogPortal>
          <DialogOverlay />
          <DialogPrimitive.Popup
            aria-label={t("workspace.details.name")}
            className="float fixed inset-x-2 bottom-2 z-50 flex h-[78dvh] flex-col overflow-hidden outline-none transition-transform duration-300 ease-(--ease-fluid) data-ending-style:translate-y-[104%] data-starting-style:translate-y-[104%] motion-reduce:transition-none sm:inset-y-2 sm:left-auto sm:h-auto sm:w-[360px] sm:data-ending-style:translate-x-[104%] sm:data-ending-style:translate-y-0 sm:data-starting-style:translate-x-[104%] sm:data-starting-style:translate-y-0"
          >
            {details}
          </DialogPrimitive.Popup>
        </DialogPortal>
      </Dialog>
    </BoardContext>
  );
}

/** The small "i" of a module, which shows its details beside the list. */
export function DetailsButton({ thing, className }: { thing: BoardModule; className?: string }) {
  const { isShown, toggleDetails } = useBoard();
  const shown = isShown(thing);
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="quiet" size="icon-sm" aria-label={t("workspace.details.of", { module: thing.module.name })} aria-pressed={shown} onClick={() => toggleDetails(thing)} className={className} />}>
        <Info />
      </TooltipTrigger>
      <TooltipContent>{t(shown ? "workspace.details.hide" : "workspace.details.name")}</TooltipContent>
    </Tooltip>
  );
}
