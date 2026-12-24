"use client";

import { type SavedView, type SavedViews, VIEW_KEYS, VIEW_NAME_MAX } from "@kinemate/schema";
import type { PreviewHandle } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { Bookmark, Pencil, ScissorsLineDashed } from "lucide-react";
import { motion, Reorder, useDragControls, useReducedMotion } from "motion/react";
import { type FormEvent, type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { toast } from "sonner";
import { DeleteButton } from "@/components/delete-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Keys } from "@/components/keys";
import { BarCard, CardTop } from "./bar-card";
import { CARD_FOOT } from "./stage-card";
import { movedIn, ReorderGrip } from "./reorder-grip";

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
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  // Building went to someone else: the name you were typing is not saved, so its field goes.
  if (renaming !== null && !canEdit) setRenaming(null);
  const looking = query.trim().toLowerCase();
  const shown = looking ? views.filter((saved) => saved.name.toLowerCase().includes(looking)) : views;
  /** What a new view is called when you type no name. */
  const newName = t("model.views.newName", { number: views.length + 1 });
  /** Moving needs the whole list in sight, and no name being typed. */
  const ordering = canEdit && !looking && renaming === null;

  const save = (event: FormEvent) => {
    event.preventDefault();
    const pose = view.current?.viewNow();
    if (!pose) return void toast(t("model.views.notReady"));
    onChange([...views, { id: newId(), name: name.trim() || newName, ...pose }]);
    setName("");
  };
  const rename = (id: string, called: string) => {
    setRenaming(null);
    const trimmed = called.trim();
    if (trimmed && trimmed !== views.find((saved) => saved.id === id)?.name) onChange(views.map((saved) => (saved.id === id ? { ...saved, name: trimmed } : saved)));
  };
  const move = (id: string, by: -1 | 1) => {
    const next = movedIn(views, views.findIndex((saved) => saved.id === id), by);
    if (next) onChange(next);
  };

  return (
    <BarCard label={t("model.views.name")} icon={<Bookmark size={16} />} className="w-80 p-0">
      <CardTop title={t("model.views.title")} info={t("model.views.about")} />
      {views.length === 0 && !canEdit && <p className="border-t px-3 py-2.5 text-[13px] text-muted-foreground">{t("model.views.none")}</p>}
      {/* The search stays while it holds words, also once there are fewer views: its words still choose the rows. */}
      {(views.length >= SEARCH_FROM || query) && (
        <div className="border-t px-3 py-2">
          <Input aria-label={t("model.views.find")} placeholder={t("model.views.find")} className="h-7" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
      )}
      {views.length > 0 && (
        <ScrollArea className="max-h-72 border-t" viewport={<motion.div layoutScroll />}>
          <Reorder.Group axis="y" as="ul" aria-label={t("model.views.title")} values={shown} onReorder={ordering ? onChange : () => {}} className="flex flex-col px-1.5 py-1">
            {shown.map((saved) => {
              const at = views.indexOf(saved);
              return (
                <ViewRow
                  key={saved.id}
                  saved={saved}
                  keys={at < VIEW_KEYS ? `shift+${at + 1}` : undefined}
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
            {shown.length === 0 && <li className="px-2 py-2 text-[13px] text-muted-foreground">{t("model.views.noneFound")}</li>}
          </Reorder.Group>
        </ScrollArea>
      )}
      {canEdit && (
        <form onSubmit={save} className={cn(CARD_FOOT, "flex-nowrap")}>
          <Input aria-label={t("model.views.nameField")} placeholder={newName} maxLength={VIEW_NAME_MAX} value={name} onChange={(event) => setName(event.target.value)} className="h-7" />
          <Button type="submit" variant="raised" size="sm">
            {t("model.views.save")}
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
      {ordering && <ReorderGrip name={saved.name} drag={drag} onMove={onMove} />}
      {renaming ? (
        <Input aria-label={t("model.views.newNameFor", { view: saved.name })} defaultValue={saved.name} maxLength={VIEW_NAME_MAX} autoFocus onKeyDown={onFieldKey} onBlur={onFieldBlur} className="h-7" />
      ) : (
        <Button variant="quiet" size="sm" title={saved.name} className={cn("min-w-0 flex-1 justify-start", !ordering && "pl-1.5", !canEdit && "pr-1.5")} onClick={onGo}>
          <span className="truncate text-foreground">{saved.name}</span>
          {saved.cut && <ScissorsLineDashed role="img" aria-label={t("model.views.withSection")} className="shrink-0 text-muted-foreground" />}
          {keys && <Keys keys={keys} className="ml-auto" />}
        </Button>
      )}
      {canEdit && !renaming && (
        <>
          <Button ref={renameButton} variant="quiet" size="icon-sm" aria-label={t("model.views.rename", { view: saved.name })} onClick={onRename}>
            <Pencil />
          </Button>
          <DeleteButton
            label={t("model.views.delete.one", { view: saved.name })}
            submitLabel={t("model.views.delete.action")}
            title={t("model.views.delete.title", { view: saved.name })}
            description={t("model.views.delete.about")}
            onDelete={async () => onDelete()}
            done={t("model.views.delete.done", { view: saved.name })}
          >
            {t("model.views.delete.what")}
          </DeleteButton>
        </>
      )}
    </Reorder.Item>
  );
}
