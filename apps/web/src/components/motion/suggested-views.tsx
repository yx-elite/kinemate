"use client";

import { type SavedView, type SavedViews, type SuggestedView, VIEW_KEYS, VIEWS_MAX } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { Bookmark, Check, Eye, ScissorsLineDashed } from "lucide-react";
import { createContext, type ReactNode, type RefObject, use } from "react";
import { toast } from "sonner";
import { newId } from "@/components/model/views-card";
import { Button } from "@/components/ui/button";
import { useMac } from "@/lib/shortcuts";
import { AGENT } from "@/lib/agent";

/**
 * The module's saved views, for the chat: the 3D view to preview a view in, and `onChange` to save
 * the list, left out in a window that doesn't build.
 */
export type ViewsHere = { views: SavedViews; view: RefObject<PreviewHandle | null>; onChange?: (views: SavedViews) => void };
const ViewsContext = createContext<ViewsHere | null>(null);

/** Gives the chat under it the module's saved views, so Kinora's suggested views can join them. */
export function ViewsProvider({ value, children }: { value: ViewsHere; children: ReactNode }) {
  return <ViewsContext value={value}>{children}</ViewsContext>;
}

/** Add and Undo share one width, so they line up down the list. */
const SIDE_BUTTON = "w-14";

/** Whether the camera of `saved` looks from the side `from`, as a view framed from it does, within a tenth of a degree. */
function looksFrom({ position, target }: SavedView, from: SuggestedView["from"]) {
  const away = position.map((at, axis) => at - target[axis]!);
  const along = away.reduce((sum, part, axis) => sum + part * from[axis]!, 0);
  return along > 0.999998 * Math.hypot(...away) * Math.hypot(...from);
}

/** Whether `saved` is the view `suggested` became: the same name and parts, from the same side, cut if it asks for a cut. */
const isFrom = (saved: SavedView, suggested: SuggestedView) =>
  saved.name === suggested.name && saved.parts?.join("\n") === suggested.parts.join("\n") && !saved.cut === !suggested.cut && looksFrom(saved, suggested.from);

/**
 * The views Kinora suggests, under its `suggest_views` row: a click on a name previews the view in
 * 3D, and Add saves it with the builder's views, at the end of the list, so it may get a key. A view
 * added shows its key and Undo. Add all saves every view not added yet. Each add or undo is one
 * change, so Undo in the stage's bar takes it back too.
 */
export function SuggestedViewsCard({ suggested }: { suggested: readonly SuggestedView[] }) {
  const here = use(ViewsContext);
  const shift = useMac() ? "⇧" : "Shift+";
  if (!here) return null;
  const { views, view, onChange } = here;
  /** The saved view each suggestion became, if it is saved. */
  const savedAs = suggested.map((found) => views.findIndex((saved) => isFrom(saved, found)));
  /** Each suggestion framed now, with its cut if it asks for one, or none when none of its parts shows. */
  const framed = (found: SuggestedView) => {
    const pose = view.current?.viewOf(found.parts, found.from, found.cut);
    return pose ? { ...pose, parts: [...found.parts] } : null;
  };
  const asSaved = (found: SuggestedView): SavedView | null => {
    const pose = framed(found);
    return pose && { id: newId(), name: found.name, ...pose };
  };
  const preview = (at: number) => {
    const found = suggested[at]!;
    const pose = framed(found);
    if (!pose) return void toast(`None of the parts of “${found.name}” shows now.`);
    view.current?.goTo(pose);
  };
  const add = (ats: number[]) => {
    if (!onChange) return;
    const added = ats.flatMap((at) => asSaved(suggested[at]!) ?? []);
    if (added.length < ats.length) toast(ats.length === 1 ? "None of its parts shows now, so it can't be framed." : "Some views have no part that shows now, so they were left out.");
    if (added.length === 0) return;
    if (views.length + added.length > VIEWS_MAX) return void toast(`A module keeps ${VIEWS_MAX} views at most. Delete some first.`);
    onChange([...views, ...added]);
  };
  const undo = (at: number) => onChange?.(views.filter((_, index) => index !== savedAs[at]));
  const left = suggested.flatMap((_, at) => (savedAs[at] === -1 ? [at] : []));

  return (
    <section aria-label={`Views ${AGENT} suggests`} className="pane my-1 overflow-hidden">
      <p className="flex h-9 items-center gap-2 border-b px-3 text-[13px] font-medium">
        <Bookmark size={14} className="text-muted-foreground" />
        Suggested views
        {onChange && left.length > 1 && (
          <Button variant="link" size="sm" className="-mr-2.5 ml-auto" onClick={() => add(left)}>
            Add all
          </Button>
        )}
      </p>
      <ul className="flex flex-col p-1">
        {suggested.map((found, at) => {
          const index = savedAs[at]!;
          return (
            <li key={at} className="flex h-9 items-center gap-1">
              <Button variant="quiet" size="sm" title={`Show “${found.name}” in 3D`} className="min-w-0 flex-1 justify-start gap-2 pl-1.5" onClick={() => preview(at)}>
                <Eye size={14} className="text-muted-foreground" />
                <span className="truncate text-foreground">{found.name}</span>
                {found.cut && <ScissorsLineDashed role="img" aria-label="with a section" className="shrink-0 text-muted-foreground" />}
                {index !== -1 && (
                  <span className="ml-auto flex shrink-0 items-center gap-1 pl-2 text-xs text-muted-foreground">
                    <Check size={13} aria-hidden />
                    {index < VIEW_KEYS ? <kbd className="font-sans">{`${shift}${index + 1}`}</kbd> : "Added"}
                  </span>
                )}
              </Button>
              {onChange &&
                (index === -1 ? (
                  <Button variant="raised" size="sm" className={SIDE_BUTTON} aria-label={`Add “${found.name}” to the saved views`} onClick={() => add([at])}>
                    Add
                  </Button>
                ) : (
                  <Button variant="quiet" size="sm" className={SIDE_BUTTON} aria-label={`Take “${found.name}” out of the saved views`} onClick={() => undo(at)}>
                    Undo
                  </Button>
                ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
