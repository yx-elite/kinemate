"use client";

import type { SavedViews } from "@kinemate/schema";
import { type PreviewHandle, type ViewSide, VIEWS } from "@kinemate/viewer";
import { cn } from "cn";
import { ArrowDownFromLine, Fullscreen, Redo2, Scan, Undo2 } from "lucide-react";
import { type KeyboardEvent as KeyEvent, type ReactElement, type ReactNode, type RefObject, useEffect, useEffectEvent, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { GLIDE } from "@/lib/glide";
import { useMac } from "@/lib/shortcuts";
import { ABOVE_DOCK } from "./stage-card";
import type { History } from "./use-history";

/** The number keys that look from each side, as in a CAD program. */
export const VIEW_KEYS: Record<string, ViewSide> = { 1: VIEWS.front, 2: VIEWS.back, 3: VIEWS.left, 4: VIEWS.right, 5: VIEWS.top, 6: VIEWS.bottom };

/** Which saved view the key under each number goes to, whatever Shift makes of it on this keyboard: Digit1 is the first. */
const viewAt = (code: string) => (/^Digit[1-9]$/.test(code) ? Number(code.slice(5)) - 1 : -1);

/** Inputs that hold no text, such as the hidden input of a radio: keys pressed there are the page's. */
const NOT_TEXT = ["radio", "checkbox", "range", "button", "submit", "reset", "color", "file"];

/** Whether a key pressed in `target` is typing, which keeps its own undo and its own digits. */
export const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && !NOT_TEXT.includes(target.type)));

/** Whether a menu or dialog is open: it takes the keys for itself, Escape too, which closes it first. */
export const menuOpen = () => document.querySelector('[role="dialog"], [role="menu"]') !== null;

/**
 * Enter is Done and Escape is Cancel for a tool's card on the stage, such as the Section card. A key
 * pressed elsewhere on the page is heard before the selection does, unless a menu is open or a field
 * has the keys. A key pressed in the card is heard after its field, so Enter keeps a typed number
 * first; Enter on one of its buttons presses that button. Give the card `ref` and `onKeyDown`.
 */
export function useDoneKeys<T extends HTMLElement>(onDone: () => void, onCancel: () => void) {
  const ref = useRef<T>(null);
  /** Says whether the key was Enter or Escape. */
  const finish = (key: string) => {
    if (key === "Enter") onDone();
    else if (key === "Escape") onCancel();
    else return false;
    return true;
  };
  const press = useEffectEvent((event: KeyboardEvent) => {
    const inCard = event.target instanceof Node && ref.current?.contains(event.target);
    if (inCard || event.defaultPrevented || typing(event.target) || menuOpen()) return;
    if (finish(event.key)) event.preventDefault();
  });
  useEffect(() => {
    window.addEventListener("keydown", press, { capture: true });
    return () => window.removeEventListener("keydown", press, { capture: true });
  }, []);
  const onKeyDown = (event: KeyEvent) => {
    if (event.key === "Enter" && event.target instanceof HTMLButtonElement) return;
    if (!finish(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  return { ref, onKeyDown };
}

/**
 * The bar at the bottom right of the stage: undo and redo, the two views that frame the model, the
 * switch that lets you turn below the floor, and `children`, such as the display menu. It never
 * moves: cards on the right end above it. What the stage measures shows by the view cube instead
 * (`Readouts`), so the bar stays short.
 *
 * The keys work anywhere on the page but in a text field: ⌘Z and ⇧⌘Z (Ctrl+Z and Ctrl+Y) undo and
 * redo, 0 resets the view, F fits the `selected` part to the screen, or the whole model when none
 * is, 1 to 6 look from each side, and Shift+1 to Shift+9 go to the first nine saved `views`.
 */
export function StageTools({
  view,
  selected,
  views,
  belowFloor,
  onBelowFloor,
  lead,
  children,
}: {
  view: RefObject<PreviewHandle | null>;
  selected: string | null;
  views: SavedViews;
  /** Whether you may turn the camera below the floor. */
  belowFloor: boolean;
  onBelowFloor: (on: boolean) => void;
  /** Buttons before the camera's, such as undo and redo on a phone, which has no bar by the module's name. */
  lead?: ReactNode;
  children: ReactNode;
}) {
  const fit = () => (selected === null ? view.current?.fitView() : view.current?.fitPart(selected));
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || typing(event.target)) return;
    const key = event.key.toLowerCase();
    if (event.metaKey || event.ctrlKey || menuOpen()) return;
    const stage = view.current;
    if (event.shiftKey) {
      const saved = views[viewAt(event.code)];
      if (saved) stage?.goTo(saved);
    } else if (key === "0") stage?.resetView();
    else if (key === "f") fit();
    else if (VIEW_KEYS[key]) stage?.viewFrom(VIEW_KEYS[key]);
  });
  useEffect(() => {
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);

  return (
    <div className={cn("menu absolute right-3 bottom-3 flex max-w-[calc(100%-1.5rem)] flex-wrap items-center justify-end gap-y-1 p-1", ABOVE_DOCK, GLIDE)}>
      <div role="toolbar" aria-label="View" className="flex items-center gap-0.5">
        {lead && (
          <>
            {lead}
            <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
          </>
        )}
        <Tool label="Reset view" keys={["0", "0"]} render={<Button variant="quiet" size="icon-sm" onClick={() => view.current?.resetView()} />}>
          <Scan size={16} />
        </Tool>
        <Tool label={selected === null ? "Fit to screen" : "Fit selected part"} keys={["F", "F"]} render={<Button variant="quiet" size="icon-sm" onClick={fit} />}>
          <Fullscreen size={16} />
        </Tool>
        <Tool label="Turn below the floor" render={<Button variant="quiet" size="icon-sm" aria-pressed={belowFloor} onClick={() => onBelowFloor(!belowFloor)} />}>
          <ArrowDownFromLine size={16} />
        </Tool>
        <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />
        {children}
      </div>
    </div>
  );
}

/**
 * The keys for undo and redo, anywhere on the page, also while the 3D view is still loading: ⌘Z or
 * Ctrl+Z undoes, ⇧⌘Z, Ctrl+Shift+Z or Ctrl+Y redoes. Words you type undo themselves.
 */
export function useUndoKeys(history: History) {
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || typing(event.target) || !(event.metaKey || event.ctrlKey)) return;
    const key = event.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    event.preventDefault();
    if (key === "y" || event.shiftKey) history.redo();
    else history.undo();
  });
  useEffect(() => {
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
}

/**
 * Undo and redo, beside the module's name at the top left, because they act on the module and on
 * what you hid, not on the camera. They always stand there, grey while there is nothing to undo or
 * redo, or while this window doesn't build and the step would change the module. Their keys work
 * from `useUndoKeys`, anywhere on the page.
 */
export function UndoRedo({ history }: { history: History }) {
  // On a Mac the tooltips show ⌘, elsewhere Ctrl. Either key works everywhere.
  const keys: Record<"undo" | "redo", Keys> = useMac()
    ? { undo: ["⌘Z", "Meta+Z"], redo: ["⇧⌘Z", "Meta+Shift+Z"] }
    : { undo: ["Ctrl+Z", "Control+Z"], redo: ["Ctrl+Y", "Control+Y"] };
  return (
    <>
      <Tool label="Undo" keys={keys.undo} side="bottom" render={<Button variant="quiet" size="icon-sm" disabled={!history.canUndo} onClick={history.undo} />}>
        <Undo2 size={16} />
      </Tool>
      <Tool label="Redo" keys={keys.redo} side="bottom" render={<Button variant="quiet" size="icon-sm" disabled={!history.canRedo} onClick={history.redo} />}>
        <Redo2 size={16} />
      </Tool>
    </>
  );
}

/** A shortcut as the tooltip shows it, and as screen readers name it. */
type Keys = [shown: string, named: string];

/** A button named by its tooltip, which also shows its key, such as a quiet icon button in the bar. */
export function Tool({ label, keys, side = "top", render, children }: { label: string; keys?: Keys; side?: "top" | "bottom"; render: ReactElement; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger aria-label={label} aria-keyshortcuts={keys?.[1]} render={render}>
        {children}
      </TooltipTrigger>
      <TooltipContent side={side}>
        {label}
        {keys && <kbd className="font-sans opacity-60">{keys[0]}</kbd>}
      </TooltipContent>
    </Tooltip>
  );
}
