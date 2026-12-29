"use client";

import { NOTE_LONGEST, noteProblem as problemOf, SaveResult } from "@kinemate/schema";
import { t, told } from "@kinemate/words";
import { type ReactNode, useEffect, useEffectEvent, useId, useState } from "react";
import { toast } from "sonner";
import { useBuilder } from "@/components/builder-state";
import { editsLanded } from "@/hooks/use-lands-before-version";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { shortcutText, useMac } from "@/lib/shortcuts";
import { onAskToSaveVersion, versionsChanged } from "@/lib/module-signals";
import { windowId } from "@/lib/window-id";

/** What is wrong with a note, or nothing when it is fine. An empty note is fine: it saves no note. */
export function noteProblem(note: string): string | undefined {
  const problem = note ? problemOf(note) : null;
  return problem ? told(problem) : undefined;
}

/**
 * Saves a version of `module` with `note` when there is one, and tells every list on the page. It
 * waits first: every edit made before the save goes into the version, also one still on its way.
 */
export async function saveVersion(module: { workspaceId: string; moduleId: string }, note: string): Promise<SaveResult> {
  await editsLanded();
  return api.post(moduleApi(module.workspaceId, module.moduleId, "versions"), SaveResult, { window: windowId(), ...(note && { note }) }).finally(versionsChanged);
}

/** The note you type for a version, and the save that takes it. */
export type VersionNoteState = { typed: string; setTyped: (typed: string) => void; saving: boolean; save: () => void };

/**
 * Saves a version of the module this page shows, with the note you typed when there is one, and
 * says how it went in a toast. `onSend` runs as the save starts, to close the note's card, and
 * `onAnswer` once the helper answered. Keep it where the card's button lives, not in the card:
 * what you typed stays until a version is saved with it, so a refused save loses no words.
 */
export function useVersionNote({ onSend, onAnswer }: { onSend: () => void; onAnswer?: () => void }): VersionNoteState {
  const { module } = useBuilder();
  const [saving, setSaving] = useState(false);
  const [typed, setTyped] = useState("");

  async function save() {
    const note = typed.trim();
    if (noteProblem(note) || saving) return;
    setSaving(true);
    onSend();
    try {
      const result = await saveVersion(module, note);
      if (result.kind === "same") toast(t("versions.save.same", { version: result.version.id }));
      else {
        toast.success(t("versions.save.saved", { version: result.version.id }));
        // A note typed again while this save was on its way stays.
        setTyped((now) => (now === typed ? "" : now));
      }
      onAnswer?.();
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : t("versions.save.failed"));
    } finally {
      setSaving(false);
    }
  }

  return { typed, setTyped, saving, save: () => void save() };
}

/**
 * The box for a version's note, one line and optional, with how long it is under it, or what is
 * wrong with it. `hint` shows there while the box is empty, and `children`, such as the Save button,
 * stand at the end of that line. `small` is the 28 px box of a menu-sized card.
 */
export function NoteField({ typed, onTyped, hint, small, children }: { typed: string; onTyped: (typed: string) => void; hint: string; small?: boolean; children?: ReactNode }) {
  const noteId = useId();
  const note = typed.trim();
  const problem = noteProblem(note);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={noteId} className="flex items-baseline justify-between text-[13px] font-medium">
        {t("versions.note.name")}
        <span className="text-xs font-normal text-muted-foreground">{t("versions.note.optional")}</span>
      </label>
      <Input
        id={noteId}
        value={typed}
        onChange={(event) => onTyped(event.target.value)}
        placeholder={t("versions.note.example")}
        autoComplete="off"
        autoFocus
        aria-invalid={!!problem}
        aria-describedby={`${noteId}-foot`}
        className={small ? "h-7 px-2.5 text-[13px] md:text-[13px]" : "text-sm md:text-sm"}
      />
      <div className="flex items-center justify-between gap-3">
        <p id={`${noteId}-foot`} role={problem ? "alert" : undefined} className={problem ? "text-xs text-bad" : "text-xs text-muted-foreground tabular-nums"}>
          {problem ?? (note ? `${note.length} / ${NOTE_LONGEST}` : hint)}
        </p>
        {children}
      </div>
    </div>
  );
}

/**
 * What the card that saves a version asks: an optional note of one line. Enter saves, with or
 * without one. The Versions card on the Overview and the builder's card on the 3D stage both show it.
 */
export function VersionNoteForm({ note: { typed, setTyped, save } }: { note: VersionNoteState }) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <NoteField typed={typed} onTyped={setTyped} hint={t("versions.note.enterSaves")} small>
        <Button data-guide="save-note" type="submit" size="sm" disabled={!!noteProblem(typed.trim())}>
          {t("common.save")}
        </Button>
      </NoteField>
    </form>
  );
}

/** One toast each, however often the keys are pressed. */
const SAVES_ITSELF = "saves-itself";

/**
 * The save keys on a module's pages, wherever the focus is. ⌘S (Ctrl+S on Windows) never opens the
 * browser's "Save page" box: a toast says that Kinemate saves by itself, and how to keep a version.
 * ⌥⌘S (Ctrl+Alt+S) calls `ask`, which opens the card that saves a version, or says what to do first
 * while this window isn't building. A menu row that saves a version asks the same way
 * (`askToSaveVersion`). One part of a page listens, the one that owns that card, and only while `on`.
 */
export function useVersionKeys(ask: () => void, on = true) {
  const { canEdit } = useBuilder();
  const mac = useMac();
  const asked = useEffectEvent(() => {
    if (canEdit) ask();
  });
  useEffect(() => (on ? onAskToSaveVersion(asked) : undefined), [on]);
  const press = useEffectEvent((event: KeyboardEvent) => {
    // By the key's place, not its letter: Option+S types "ß" on a Mac. AltGr is Ctrl+Alt on Windows, and types a letter there.
    if (event.code !== "KeyS" || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.getModifierState("AltGraph")) return;
    event.preventDefault();
    if (event.repeat) return;
    if (!event.altKey) toast(t("versions.save.byItself", { keys: shortcutText("saveVersion", mac) }), { id: SAVES_ITSELF });
    else if (canEdit) ask();
    else toast(t("versions.save.startFirst"), { id: SAVES_ITSELF });
  });
  // Before the page's other keys, so the browser's own box never opens, whatever has the focus.
  useEffect(() => {
    if (!on) return;
    window.addEventListener("keydown", press, { capture: true });
    return () => window.removeEventListener("keydown", press, { capture: true });
  }, [on]);
}
