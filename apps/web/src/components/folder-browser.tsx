"use client";

import { type FolderEntry, FolderListing, type Place } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { ArrowUp, Folder, HardDrive, House } from "lucide-react";
import { type Dispatch, type RefObject, useEffect, useReducer, useRef } from "react";
import { cn } from "cn";
import { BrandMark } from "@/components/brand-name";
import { CODE_FIELD } from "@/components/code-field";
import { FootNote, SplitSheet } from "@/components/app-dialog";
import { ErrorNote } from "@/components/error-note";
import { Tag } from "@/components/tag";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";
import { folderName } from "@/lib/module-facts";

type Props = {
  title: string;
  description?: string;
  /** "open" picks a workspace folder. "choose" picks the folder a new workspace goes into. */
  mode: "open" | "choose";
  /** Where to start. Without it, the default folder from Settings. */
  start?: string;
  cancelLabel?: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: (folder: string) => Promise<(() => void) | void>;
};

/** `edited` is true when the person typed in the path box after the last request was sent. */
type State = { listing?: FolderListing; typed: string; edited: boolean; selected?: string; error?: string };
type Event =
  | { type: "asked" }
  | { type: "listed"; listing: FolderListing }
  | { type: "failed"; message: string }
  | { type: "typed"; text: string }
  | { type: "selected"; folder: string };

function reduce(state: State, event: Event): State {
  switch (event.type) {
    case "asked":
      return { ...state, edited: false };
    case "listed":
      // Never wipe out a path the person is still typing.
      return { listing: event.listing, typed: state.edited ? state.typed : event.listing.path, edited: state.edited };
    case "failed":
      return { ...state, error: event.message };
    case "typed":
      return { ...state, typed: event.text, edited: true, error: undefined };
    case "selected":
      return { ...state, selected: event.folder };
  }
}

// Each new request wins over older ones, so a slow answer never replaces a newer folder.
async function browse(folder: string | undefined, dispatch: Dispatch<Event>, latest: RefObject<number>) {
  const request = ++latest.current;
  dispatch({ type: "asked" });
  try {
    const listing = await api.get(folder ? `folders?path=${encodeURIComponent(folder)}` : "folders", FolderListing);
    if (request === latest.current) dispatch({ type: "listed", listing });
  } catch (failure) {
    if (request === latest.current) dispatch({ type: "failed", message: (failure as Error).message });
  }
}

const row =
  "item flex h-8 w-full shrink-0 items-center gap-2 px-2 text-left text-[13px] transition-[background-color,box-shadow] disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0";

/**
 * Kinemate's own folder browser. A web page can't see real folder paths, so the helper lists the
 * folders. You can also paste a path, such as \\server\projects.
 */
export function FolderBrowser({ title, description, mode, start, cancelLabel = t("common.cancel"), confirmLabel, onCancel, onConfirm }: Props) {
  const [{ listing, typed, selected, error: browseError }, dispatch] = useReducer(reduce, { typed: start ?? "", edited: false });
  const latest = useRef(0);
  const action = useAction();
  // Why one folder didn't open says nothing about the next one.
  const go = (folder?: string) => {
    action.clearError();
    return browse(folder, dispatch, latest);
  };
  const select = (folder: string) => {
    action.clearError();
    dispatch({ type: "selected", folder });
  };

  useEffect(() => {
    void browse(start, dispatch, latest);
  }, [start]);

  // Long paths show their end, where the folder you are in is. The browser scrolls a box back to
  // the start when it loses focus, so it scrolls to the end again then too.
  const pathBox = useRef<HTMLInputElement>(null);
  const showPathEnd = () => {
    const box = pathBox.current;
    if (box) box.scrollLeft = box.scrollWidth;
  };
  useEffect(showPathEnd, [listing?.path]);

  const target = mode === "open" ? (selected ?? (listing?.workspace ? listing.path : undefined)) : listing && !listing.workspace ? listing.path : undefined;
  const confirm = (folder = target) => {
    if (folder) action.run(() => onConfirm(folder));
  };
  const places = listing?.places ?? [];
  const error = action.error ?? browseError;

  return (
    <>
      <SplitSheet
        className="[--side:164px]"
        title={title}
        description={description}
        side={
          <ScrollArea className="dialog-side">
            <nav aria-label={t("shell.folders.places")} className="flex flex-col gap-0.5 p-2 max-sm:flex-row">
              <PlaceGroup label={t("shell.folders.computer")} places={places.filter((place) => place.kind !== "drive")} current={listing?.path} go={go} />
              <PlaceGroup label={t("shell.folders.drives")} places={places.filter((place) => place.kind === "drive")} current={listing?.path} go={go} />
            </nav>
          </ScrollArea>
        }
      >
        <form
          className="flex shrink-0 items-center gap-1.5 border-b px-4 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            void go(typed);
          }}
        >
          <Tip label={t("shell.folders.up")}>
            <Button type="button" variant="raised" size="icon-sm" disabled={!listing?.parent} onClick={() => go(listing?.parent ?? undefined)} aria-label={t("shell.folders.up")}>
              <ArrowUp />
            </Button>
          </Tip>
          <Input
            ref={pathBox}
            onBlur={() => requestAnimationFrame(showPathEnd)}
            aria-label={t("shell.folders.path")}
            value={typed}
            onChange={(event) => dispatch({ type: "typed", text: event.target.value })}
            spellCheck={false}
            className={cn("h-7", CODE_FIELD)}
          />
          <Button type="submit" variant="raised" size="sm">
            {t("shell.folders.go")}
          </Button>
        </form>
        <ScrollArea fade className="h-[min(312px,100dvh-15rem)]">
          <div role="group" aria-label={t("shell.folders.list")} className="flex flex-col gap-0.5 p-2">
            {listing?.folders.map((entry) => (
              <EntryRow key={entry.path} entry={entry} mode={mode} selected={entry.path === selected} go={go} select={select} confirm={confirm} />
            ))}
            {listing && listing.folders.length === 0 && <p className="px-2 py-3 text-[13px] text-muted-foreground">{t("shell.folders.empty")}</p>}
          </div>
        </ScrollArea>
        <ErrorNote className="border-t px-4 py-2.5 break-words">{error}</ErrorNote>
      </SplitSheet>
      <DialogFooter>
        {target && (
          <FootNote>
            <Folder aria-hidden className="size-3.5 shrink-0" />
            <span data-says={target} className="truncate">
              {folderName(target)}
            </span>
          </FootNote>
        )}
        <Button type="button" variant="raised" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button type="button" disabled={!target || action.pending} onClick={() => confirm()}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </>
  );
}

const PLACE_ICONS = { home: House, folder: Folder, drive: HardDrive } as const;

function PlaceGroup({ label, places, current, go }: { label: string; places: Place[]; current?: string; go: (folder: string) => void }) {
  if (places.length === 0) return null;
  return (
    <>
      <small className="px-2 pt-2 pb-1 text-[11px] text-muted-foreground first:pt-0.5 max-sm:hidden">{label}</small>
      {places.map((place) => {
        const Icon = PLACE_ICONS[place.kind];
        return (
          <button key={place.path} type="button" className={cn(row, "max-sm:w-auto max-sm:shrink-0")} aria-current={place.path === current} onClick={() => go(place.path)}>
            <Icon className="text-muted-foreground" />
            <span className="truncate">{place.label}</span>
          </button>
        );
      })}
    </>
  );
}

function EntryRow({ entry, mode, selected, go, select, confirm }: {
  entry: FolderEntry;
  mode: Props["mode"];
  selected: boolean;
  go: (folder: string) => void;
  select: (folder: string) => void;
  confirm: (folder: string) => void;
}) {
  if (!entry.workspace) {
    return (
      <button type="button" className={row} onClick={() => go(entry.path)}>
        <Folder className="text-muted-foreground" />
        <span className="truncate">{entry.name}</span>
      </button>
    );
  }
  // A workspace can be opened, but never hold another workspace.
  return (
    <button
      type="button"
      className={row}
      disabled={mode === "choose"}
      aria-pressed={selected}
      onClick={() => select(entry.path)}
      onDoubleClick={() => confirm(entry.path)}
    >
      <BrandMark size={16} />
      <span className="truncate">{entry.name.replace(/\.kinemate$/i, "")}</span>
      <Tag className="ml-auto">{t("shell.folders.workspace")}</Tag>
    </button>
  );
}
