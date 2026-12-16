"use client";

import { type SavedView, type SavedViews, VIEW_KEYS, VIEW_NAME_MAX } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { Bookmark, GripVertical, Pencil, ScissorsLineDashed } from "lucide-react";
import { motion, Reorder, useDragControls, useReducedMotion } from "motion/react";
import { type FormEvent, type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { toast } from "sonner";
import { DeleteButton } from "@/components/delete-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useMac } from "@/lib/shortcuts";
import { BarCard, CardTop } from "./bar-card";

/** From this many views on, the card can find one by its name. */
const SEARCH_FROM = 10;

/** A short id for a new view, unique enough within one module's list. */
export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

type Props = {
  views: SavedViews;
  /** Whether this window builds the module: only it saves, renames, moves and deletes views, for everyone. */
  canEdit: boolean;
  onChange: (views: SavedViews) => void;
  view: RefObject<PreviewHandle | null>;
};

/**
 * The Views button in the stage's bar, and its card: the views the builder saved, in the builder's
 * order. A click on one takes the camera there, and the first nine also go with Shift and their
 * number. The builder saves how the camera looks now under a name, renames a view, drags it up or
 * down by its grip (or moves it with the arrow keys there) to choose which have keys, and deletes
 * it. Undo brings any change back. From ten views on, a search finds one by its name.
 */
export function ViewsCard({ views, canEdit, onChange, view }: Props) {
  const shift = useMac() ? "⇧" : "Shift+";
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const looking = query.trim().toLowerCase();
  const shown = looking ? views.filter((saved) => saved.name.toLowerCase().includes(looking)) : views;
  /** Moving needs the whole list in sight, and no name being typed. */
  const ordering = canEdit && !looking && renaming === null;

  const save = (event: FormEvent) => {
    event.preventDefault();
    const pose = view.current?.pose();
    if (!pose) return void toast("The view can be saved once the model shows.");
    onChange([...views, { id: newId(), name: name.trim() || `View ${views.length + 1}`, ...pose }]);
    setName("");
  };
  const rename = (id: string, called: string) => {
    setRenaming(null);
    const trimmed = called.trim();
    if (trimmed && trimmed !== views.find((saved) => saved.id === id)?.name) onChange(views.map((saved) => (saved.id === id ? { ...saved, name: trimmed } : saved)));
  };
  const move = (id: string, by: -1 | 1) => {
    const at = views.findIndex((saved) => saved.id === id);
    const to = at + by;
    if (to < 0 || to >= views.length) return;
    const next = [...views];
    [next[at], next[to]] = [next[to]!, next[at]!];
    onChange(next);
  };

  return (
    <BarCard label="Views" icon={<Bookmark size={16} />} className="w-80 p-0">
      <CardTop title="Saved views" info="The builder saves them for everyone. Press Shift and a view's number to go there." />
      {views.length === 0 && !canEdit && <p className="border-t px-3 py-2.5 text-[13px] text-muted-foreground">No saved views yet.</p>}
      {views.length > SEARCH_FROM && (
        <div className="border-t p-2">
          <Input aria-label="Find a view" placeholder="Find a view" className="h-7" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
      )}
      {views.length > 0 && (
        <ScrollArea className="max-h-72 border-t" viewport={<motion.div layoutScroll />}>
          <Reorder.Group axis="y" as="ul" aria-label="Saved views" values={shown} onReorder={ordering ? onChange : () => {}} className="flex flex-col px-1.5 py-1">
            {shown.map((saved) => {
              const at = views.indexOf(saved);
              return (
                <ViewRow
                  key={saved.id}
                  saved={saved}
                  keys={at < VIEW_KEYS ? `${shift}${at + 1}` : undefined}
                  canEdit={canEdit}
                  ordering={ordering}
                  renaming={renaming === saved.id}
                  onGo={() => view.current?.goTo(saved)}
                  onRename={() => setRenaming(saved.id)}
                  onRenamed={(called) => rename(saved.id, called)}
                  onCancel={() => setRenaming(null)}
                  onMove={(by) => move(saved.id, by)}
                  onDelete={() => onChange(views.filter((other) => other.id !== saved.id))}
                />
              );
            })}
            {shown.length === 0 && <li className="px-2 py-2 text-[13px] text-muted-foreground">No view has that name.</li>}
          </Reorder.Group>
        </ScrollArea>
      )}
      {canEdit && (
        <form onSubmit={save} className="flex gap-1.5 border-t p-2">
          <Input aria-label="Name of the view" placeholder={`View ${views.length + 1}`} maxLength={VIEW_NAME_MAX} value={name} onChange={(event) => setName(event.target.value)} className="h-7" />
          <Button type="submit" variant="raised" size="sm">
            Save view
          </Button>
        </form>
      )}
    </BarCard>
  );
}

type RowProps = {
  saved: SavedView;
  /** The key that goes to it, such as ⇧3, for the first nine. */
  keys?: string;
  canEdit: boolean;
  ordering: boolean;
  renaming: boolean;
  onGo: () => void;
  onRename: () => void;
  onRenamed: (name: string) => void;
  onCancel: () => void;
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
};

/**
 * One saved view: its grip in the builder's window, its name, which takes the camera there, a mark
 * when it cuts the machine, its key, and the builder's rename and delete buttons. While it is
 * renamed, its name is a field: Enter or a click away keeps the new name, Escape keeps the old one.
 */
function ViewRow({ saved, keys, canEdit, ordering, renaming, onGo, onRename, onRenamed, onCancel, onMove, onDelete }: RowProps) {
  const drag = useDragControls();
  const still = useReducedMotion();
  /** While dragged, the row is solid, so it covers the rows it passes; at rest the card's own surface shows through. */
  const [lifted, setLifted] = useState(false);
  const renameButton = useRef<HTMLButtonElement>(null);
  /** Set once the field is done with, so a rename ends once: Enter, Escape or a click away. */
  const settled = useRef(false);
  /** Enter and Escape give focus back to the Rename button, so the keyboard keeps its place. */
  const refocus = useRef(false);
  useEffect(() => {
    if (renaming) settled.current = false;
    else if (refocus.current) {
      refocus.current = false;
      renameButton.current?.focus();
    }
  }, [renaming]);
  const onGripKey = (event: KeyboardEvent) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    onMove(event.key === "ArrowUp" ? -1 : 1);
  };
  const onFieldKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" && event.key !== "Escape") return;
    // Focus moves to the Rename button at once, so the key must not go on and press it too.
    event.preventDefault();
    settled.current = true;
    refocus.current = true;
    if (event.key === "Enter") return onRenamed(event.currentTarget.value);
    // Escape takes the name back, and leaves the card open.
    event.stopPropagation();
    onCancel();
  };
  const onFieldBlur = (event: FormEvent<HTMLInputElement>) => {
    if (settled.current) return;
    settled.current = true;
    onRenamed(event.currentTarget.value);
  };
  return (
    <Reorder.Item value={saved} as="li" dragListener={false} dragControls={drag} drag={ordering ? "y" : false} transition={still ? { duration: 0 } : undefined} onDragStart={() => setLifted(true)} onDragEnd={() => setLifted(false)} className={cn("flex h-9 items-center gap-0.5", lifted && "bg-popover")}>
      {ordering && (
        <button
          type="button"
          aria-label={`Move ${saved.name}`}
          title="Drag, or use the arrow keys"
          onPointerDown={(event) => drag.start(event)}
          onKeyDown={onGripKey}
          className="focus-ring item grid h-7 w-5 shrink-0 cursor-grab touch-none place-items-center text-muted-foreground active:cursor-grabbing"
        >
          <GripVertical size={14} />
        </button>
      )}
      {renaming ? (
        <Input aria-label={`New name for ${saved.name}`} defaultValue={saved.name} maxLength={VIEW_NAME_MAX} autoFocus onKeyDown={onFieldKey} onBlur={onFieldBlur} className="h-7" />
      ) : (
        <Button variant="quiet" size="sm" title={saved.name} className={cn("min-w-0 flex-1 justify-start", !ordering && "pl-1.5", !canEdit && "pr-1.5")} onClick={onGo}>
          <span className="truncate text-foreground">{saved.name}</span>
          {saved.cut && <ScissorsLineDashed role="img" aria-label="with a section" className="shrink-0 text-muted-foreground" />}
          {keys && <kbd className="ml-auto shrink-0 font-sans text-xs text-muted-foreground">{keys}</kbd>}
        </Button>
      )}
      {canEdit && !renaming && (
        <>
          <Button ref={renameButton} variant="quiet" size="icon-sm" aria-label={`Rename ${saved.name}`} onClick={onRename}>
            <Pencil />
          </Button>
          <DeleteButton label={`Delete ${saved.name}`} submitLabel="Delete view" title={`Delete ${saved.name}?`} description="A saved camera view of this module." onDelete={async () => onDelete()} done={`Deleted ${saved.name}`}>
            It is gone for everyone who opens this module. Undo brings it back.
          </DeleteButton>
        </>
      )}
    </Reorder.Item>
  );
}
