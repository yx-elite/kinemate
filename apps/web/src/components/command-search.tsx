"use client";

import { SearchIndex, type SearchWorkspace } from "@kinemate/schema";
import { inEnglish, type Said, say, t, told } from "@kinemate/words";
import { Box, Layers, Search, Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { settingsSections } from "@/components/app-shell/nav";
import { ErrorNote } from "@/components/error-note";
import { Keys } from "@/components/keys";
import { Dialog, DialogContent, DialogDescription, DialogSheet, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { placeTab, type TabPlace } from "@/components/desktop/use-tabs";
import { api } from "@/lib/api";
import { moduleHref, workspaceHref } from "@/lib/hrefs";
import { shortPath } from "@/lib/short-path";
import { showShortcuts, useShortcut } from "@/lib/shortcuts";

/** The lists, in their order. */
const GROUPS = ["workspaces", "modules", "settings"] as const;
type SearchGroup = (typeof GROUPS)[number];

type PaletteItem = {
  id: string;
  group: SearchGroup;
  label: string;
  meta: string;
  /** The whole path, for a row whose `meta` shows a short one. */
  title?: string;
  href: string;
  keywords: string;
};

const GROUP_ICONS = { workspaces: Box, modules: Layers, settings: Settings } as const;

/** Words that find a row: in the language of the app and in English, as many people type an English word in any language. */
const findBy = (said: Said) => `${told(said)} ${inEnglish(said)}`;

const settingItems = (): PaletteItem[] =>
  settingsSections().map(({ slug, label }) => ({
    id: `setting:${slug}`,
    group: "settings",
    label,
    meta: t(`search.settingAbout.${slug}`),
    href: `/settings/${slug}`,
    keywords: findBy([say(`search.settingAbout.${slug}`), say(`search.settingWords.${slug}`)]),
  }));

function buildItems(all: SearchWorkspace[]): PaletteItem[] {
  // A workspace that can't be read now, such as one on a share that is away, has nothing to open.
  const workspaces = all.filter((ws) => ws.problem === null);
  const workspaceItems: PaletteItem[] = workspaces.map((ws) => ({
    id: `ws:${ws.id}`,
    group: "workspaces",
    label: ws.name,
    meta: `${shortPath(ws.folder)} · ${t("counts.modules", { count: ws.modules.length })}`,
    title: ws.folder,
    href: workspaceHref(ws.id),
    keywords: `${ws.folder} ${findBy(say(ws.network ? "search.words.sharedWorkspace" : "search.words.workspace"))}`,
  }));

  const moduleItems: PaletteItem[] = workspaces.flatMap((ws) =>
    ws.modules.map((mod) => ({
      id: `mod:${ws.id}:${mod.id}`,
      group: "modules",
      label: mod.name,
      meta: ws.name,
      href: moduleHref(ws.id, mod.id),
      keywords: findBy(say("search.words.module")),
    })),
  );

  return [...workspaceItems, ...moduleItems, ...settingItems()];
}

/**
 * Global quick-search palette (`⌘K` / `Ctrl+K`) for workspaces, modules and settings. With `newTab`, from
 * the desktop app's tabs, it lists only the modules, and the one you pick gets its tab there.
 */
export function CommandSearch({ open, newTab, onOpenChange }: { open: boolean; newTab?: TabPlace; onOpenChange: (open: boolean) => void }) {
  const [workspaces, setWorkspaces] = useState<SearchWorkspace[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [session, setSession] = useState(0);

  const handleOpenChange = (next: boolean) => {
    if (next) setSession((prev) => prev + 1);
    onOpenChange(next);
  };

  useShortcut("search", () => handleOpenChange(!open));

  useEffect(() => {
    if (!open) return;
    let alive = true;
    api
      .get("search", SearchIndex)
      .then((data) => {
        if (alive) {
          setWorkspaces(data.workspaces);
          setProblem(undefined);
          setLoaded(true);
        }
      })
      .catch((failure: Error) => {
        if (alive) {
          setProblem(failure.message);
          setLoaded(true);
        }
      });
    return () => {
      alive = false;
    };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={false} className="top-[14vh] bottom-auto sm:max-w-[640px]">
        <DialogTitle className="sr-only">{t(newTab ? "search.newTab.title" : "search.title")}</DialogTitle>
        <DialogDescription className="sr-only">{t(newTab ? "search.newTab.about" : "search.about")}</DialogDescription>
        <CommandSearchBody key={session} newTab={newTab} workspaces={workspaces} loading={!loaded} problem={problem} onClose={() => handleOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

/** `problem` says why the workspaces couldn't be read, if they couldn't. */
function CommandSearchBody({ workspaces, newTab, loading, problem, onClose }: { workspaces: SearchWorkspace[]; newTab?: TabPlace; loading: boolean; problem?: string; onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  /** The chosen row, and whether the keyboard chose it: the list may not show that one yet. */
  const [active, setActive] = useState({ index: 0, byKeys: false });
  const listId = useId();
  const rowId = (index: number) => `${listId}-${index}`;
  const onShortcuts = () => {
    onClose();
    showShortcuts(true);
  };

  useEffect(() => {
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  const allItems = useMemo(() => buildItems(workspaces).filter((item) => !newTab || item.group === "modules"), [workspaces, newTab]);

  const filtered = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return allItems;
    return allItems.filter((item) => {
      const hay = `${item.label} ${item.meta} ${item.keywords}`.toLowerCase();
      return terms.every((term) => hay.includes(term));
    });
  }, [allItems, query]);

  const safeIndex = filtered.length === 0 ? 0 : Math.min(active.index, filtered.length - 1);
  const choose = (index: number) => setActive({ index, byKeys: true });
  useEffect(() => {
    if (active.byKeys) document.getElementById(`${listId}-${active.index}`)?.scrollIntoView({ block: "nearest" });
  }, [active, listId]);

  const selectItem = (item: PaletteItem) => {
    onClose();
    if (newTab) placeTab(item.href, newTab);
    router.push(item.href);
  };

  const grouped = useMemo(
    () =>
      GROUPS.map((group) => ({
        group,
        items: filtered.filter((item) => item.group === group),
      })).filter((section) => section.items.length > 0),
    [filtered],
  );

  const indexMap = useMemo(() => new Map(filtered.map((item, idx) => [item.id, idx])), [filtered]);

  return (
    <>
      <DialogSheet>
        <div className="flex items-center gap-2.5 border-b border-border/60 px-4 py-3">
          <span className="flex w-6 shrink-0 justify-center">
            <Search aria-hidden className="size-4 text-muted-foreground" />
          </span>
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              choose(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                if (filtered.length) choose((safeIndex + 1) % filtered.length);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                if (filtered.length) choose((safeIndex - 1 + filtered.length) % filtered.length);
              } else if (event.key === "Enter" && filtered[safeIndex]) {
                event.preventDefault();
                selectItem(filtered[safeIndex]);
              }
            }}
            placeholder={t(newTab ? "search.newTab.placeholder" : "search.placeholder")}
            aria-label={t(newTab ? "search.newTab.label" : "search.label")}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={filtered.length > 0}
            aria-controls={listId}
            aria-activedescendant={filtered.length > 0 ? rowId(safeIndex) : undefined}
            spellCheck={false}
            autoComplete="off"
            className="h-7 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          <Keys keys="esc" />
        </div>
        <ScrollArea className="min-h-[240px] max-h-[420px]">
          <div id={listId} role="listbox" aria-label={t("search.results")} className="p-1.5">
            {grouped.length === 0 ? (
              problem ? (
                <ErrorNote className="px-3 py-8 text-center">{problem}</ErrorNote>
              ) : (
                <p className="px-3 py-8 text-center text-[13px] text-muted-foreground">
                  {t(loading ? "search.loading" : newTab ? "search.newTab.noMatch" : "search.noMatch")}
                </p>
              )
            ) : (
              grouped.map(({ group, items }) => {
                const Icon = GROUP_ICONS[group];
                return (
                  <div key={group} className="mb-1 last:mb-0">
                    <div className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-muted-foreground">{t(`search.groups.${group}`)}</div>
                    {items.map((item) => {
                      const idx = indexMap.get(item.id) ?? 0;
                      const selected = idx === safeIndex;
                      return (
                        <button
                          key={item.id}
                          id={rowId(idx)}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          data-highlighted={selected ? "" : undefined}
                          // Not on enter: rows that scroll under a pointer at rest would take the choice from the keys.
                          onPointerMove={() => !selected && setActive({ index: idx, byKeys: false })}
                          onClick={() => selectItem(item)}
                          className="item flex h-10 w-full scroll-mt-8 scroll-mb-1.5 items-center gap-2.5 px-2.5 text-left text-[13px] text-foreground transition-colors"
                        >
                          <span className="tile">
                            <Icon aria-hidden className="size-3.5 text-muted-foreground" />
                          </span>
                          <span className="max-w-1/2 shrink-0 truncate font-medium">{item.label}</span>
                          <span data-says={item.title} className="ml-auto min-w-0 truncate text-xs text-muted-foreground tabular-nums">
                            {item.meta}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>
        </ScrollArea>
      </DialogSheet>
      <div className="flex items-center justify-between px-4 pt-2 pb-1 text-[11.5px] text-muted-foreground">
        <span className="inline-flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <Keys keys="up down" />
            {t("search.move")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Keys keys="enter" />
            {t("common.open")}
          </span>
        </span>
        {/* Every shortcut is one click from Search. */}
        <button type="button" onClick={onShortcuts} className="link inline-flex items-center gap-1.5">
          {t("shortcuts.panel.title")}
          <Keys id="shortcuts" />
        </button>
      </div>
    </>
  );
}
