"use client";

import { Mark } from "@kinemate/design";
import { type FolderEntry, FolderListing, type Place } from "@kinemate/schema";
import { ArrowUp, Folder, HardDrive, House } from "lucide-react";
import { type Dispatch, type RefObject, useEffect, useReducer, useRef } from "react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";

type Props = {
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
  "flex w-full items-center gap-2 rounded-lg px-2 py-[7px] text-left text-[13px] transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-45 aria-pressed:bg-foreground/10 aria-[current=true]:bg-surface aria-[current=true]:ring-1 aria-[current=true]:ring-border dark:aria-[current=true]:bg-muted [&_svg]:size-4 [&_svg]:shrink-0";

/**
 * Kinemate's own folder browser. A web page can't see real folder paths, so the helper lists the
 * folders. You can also paste a path, such as \\server\projects.
 */
export function FolderBrowser({ mode, start, cancelLabel = "Cancel", confirmLabel, onCancel, onConfirm }: Props) {
  const [{ listing, typed, selected, error: browseError }, dispatch] = useReducer(reduce, { typed: start ?? "", edited: false });
  const latest = useRef(0);
  const action = useAction();
  const go = (folder?: string) => browse(folder, dispatch, latest);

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
      <DialogBody>
        <div className="grid h-[300px] grid-cols-[150px_minmax(0,1fr)] overflow-hidden rounded-xl border max-sm:h-[380px] max-sm:grid-cols-1 max-sm:grid-rows-[auto_minmax(0,1fr)]">
          <nav aria-label="Places" className="flex flex-col gap-0.5 overflow-auto border-r bg-shell p-2 max-sm:flex-row max-sm:border-r-0 max-sm:border-b">
            <PlaceGroup label="This computer" places={places.filter((place) => place.kind !== "drive")} current={listing?.path} go={go} />
            <PlaceGroup label="Drives" places={places.filter((place) => place.kind === "drive")} current={listing?.path} go={go} />
          </nav>
          <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)]">
            <form
              className="flex gap-1.5 border-b p-2"
              onSubmit={(event) => {
                event.preventDefault();
                void go(typed);
              }}
            >
              <Input
                ref={pathBox}
                onBlur={() => requestAnimationFrame(showPathEnd)}
                aria-label="Folder path"
                value={typed}
                onChange={(event) => dispatch({ type: "typed", text: event.target.value })}
                spellCheck={false}
                className="h-8 bg-shell font-mono text-[13px] md:text-[13px]"
              />
              <Button type="submit" variant="outline" className="h-8">
                Go
              </Button>
            </form>
            <div role="group" aria-label="Folders" className="overflow-auto p-1.5">
              {listing?.parent && (
                <button type="button" className={row} onClick={() => go(listing.parent ?? undefined)}>
                  <ArrowUp className="text-muted-foreground" />
                  Up one folder
                </button>
              )}
              {listing?.folders.map((entry) => (
                <EntryRow key={entry.path} entry={entry} mode={mode} selected={entry.path === selected} go={go} select={(folder) => dispatch({ type: "selected", folder })} confirm={confirm} />
              ))}
              {listing && listing.folders.length === 0 && <p className="px-2 py-3 text-[13px] text-muted-foreground">No folders in here.</p>}
            </div>
          </div>
        </div>
        {error && (
          <p role="alert" className="text-[13px] break-words text-bad">
            {error}
          </p>
        )}
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" size="lg" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button type="button" size="lg" disabled={!target || action.pending} onClick={() => confirm()}>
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
      <small className="px-2 pt-2 pb-0.5 text-[11px] text-muted-foreground max-sm:hidden">{label}</small>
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
      <Mark theme="light" size={16} decorative className="shrink-0 dark:hidden" />
      <Mark theme="dark" size={16} decorative className="hidden shrink-0 dark:block" />
      <span className="truncate">{entry.name.replace(/\.kinemate$/i, "")}</span>
      <span className="ml-auto shrink-0 rounded-md bg-muted px-1.5 font-mono text-[11px]">Workspace</span>
    </button>
  );
}
