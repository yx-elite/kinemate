"use client";

import { SearchIndex, type SearchWorkspace } from "@kinemate/schema";
import { Box, Layers, Search, Settings } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { settingsSections } from "@/components/app-shell/nav";
import { Keys } from "@/components/keys";
import { Dialog, DialogContent, DialogDescription, DialogSheet, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { placeTab, type TabPlace } from "@/components/desktop/use-tabs";
import { api } from "@/lib/api";
import { moduleHref, workspaceHref } from "@/lib/hrefs";
import { countOf } from "@/lib/module-facts";
import { shortPath } from "@/lib/short-path";
import { showShortcuts, useShortcut } from "@/lib/shortcuts";

type SearchGroup = "Workspaces" | "Modules" | "Settings";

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

const SETTING_META: Record<string, { meta: string; keywords: string }> = {
  ai: { meta: "Provider · account · status", keywords: "ai provider claude code api key keychain account email sign in sign out test settings" },
  workspaces: { meta: "Default folder · recent list", keywords: "default folder recent list settings" },
  appearance: { meta: "Theme · light or dark", keywords: "theme dark light system mode settings" },
  about: { meta: "Version · licence · settings file", keywords: "version licence apache settings file about" },
};

const GROUP_ORDER: SearchGroup[] = ["Workspaces", "Modules", "Settings"];

const GROUP_ICONS = {
  Workspaces: Box,
  Modules: Layers,
  Settings,
} as const;

const settingItems = (): PaletteItem[] =>
  settingsSections().map(({ slug, label }) => ({
    id: `setting:${slug}`,
    group: "Settings",
    label,
    meta: SETTING_META[slug]?.meta ?? "Settings",
    href: `/settings/${slug}`,
    keywords: `${label} ${SETTING_META[slug]?.keywords ?? ""}`,
  }));

function buildItems(all: SearchWorkspace[]): PaletteItem[] {
  // A workspace that can't be read now, such as one on a share that is away, has nothing to open.
  const workspaces = all.filter((ws) => ws.problem === null);
  const workspaceItems: PaletteItem[] = workspaces.map((ws) => ({
    id: `ws:${ws.id}`,
    group: "Workspaces",
    label: ws.name,
    meta: `${shortPath(ws.folder)} · ${countOf(ws.modules.length, "module")}`,
    title: ws.folder,
    href: workspaceHref(ws.id),
    keywords: `${ws.name} ${ws.folder} ${ws.network ? "network share" : "computer"} workspace`,
  }));

  const moduleItems: PaletteItem[] = workspaces.flatMap((ws) =>
    ws.modules.map((mod) => ({
      id: `mod:${ws.id}:${mod.id}`,
      group: "Modules",
      label: mod.name,
      meta: ws.name,
      href: moduleHref(ws.id, mod.id),
      keywords: `${mod.name} ${ws.name} module`,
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
          setLoaded(true);
        }
      })
      .catch(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={false} className="top-[14vh] bottom-auto sm:max-w-[640px]">
        <DialogTitle className="sr-only">{newTab ? "New tab" : "Quick search"}</DialogTitle>
        <DialogDescription className="sr-only">{newTab ? "Pick a module to open in a new tab." : "Search workspaces, modules and settings."}</DialogDescription>
        <CommandSearchBody key={session} newTab={newTab} workspaces={workspaces} loading={!loaded} onClose={() => handleOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function CommandSearchBody({ workspaces, newTab, loading, onClose }: { workspaces: SearchWorkspace[]; newTab?: TabPlace; loading: boolean; onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const onShortcuts = () => {
    onClose();
    showShortcuts(true);
  };

  useEffect(() => {
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  const allItems = useMemo(() => buildItems(workspaces).filter((item) => !newTab || item.group === "Modules"), [workspaces, newTab]);

  const filtered = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return allItems;
    return allItems.filter((item) => {
      const hay = `${item.label} ${item.meta} ${item.keywords}`.toLowerCase();
      return terms.every((term) => hay.includes(term));
    });
  }, [allItems, query]);

  const safeIndex = filtered.length === 0 ? 0 : Math.min(activeIndex, filtered.length - 1);

  const selectItem = (item: PaletteItem) => {
    onClose();
    if (newTab) placeTab(item.href, newTab);
    router.push(item.href);
  };

  const grouped = useMemo(
    () =>
      GROUP_ORDER.map((group) => ({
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
              setActiveIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setActiveIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
              } else if (event.key === "Enter" && filtered[safeIndex]) {
                event.preventDefault();
                selectItem(filtered[safeIndex]);
              }
            }}
            placeholder={newTab ? "Open a module in a new tab…" : "Search workspaces, modules, settings…"}
            aria-label={newTab ? "Search modules" : "Search workspaces, modules and settings"}
            spellCheck={false}
            autoComplete="off"
            className="h-7 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          <Keys keys="esc" />
        </div>
        <ScrollArea className="min-h-[240px] max-h-[420px]">
          <div role="listbox" aria-label="Search results" className="p-1.5">
            {grouped.length === 0 ? (
              <p className="px-3 py-8 text-center text-[13px] text-muted-foreground">
                {loading ? "Loading…" : newTab ? "No matching modules." : "No matching workspaces, modules or settings."}
              </p>
            ) : (
              grouped.map(({ group, items }) => {
                const Icon = GROUP_ICONS[group];
                return (
                  <div key={group} className="mb-1 last:mb-0">
                    <div className="px-2.5 pt-2 pb-1 text-[11px] font-medium text-muted-foreground">{group}</div>
                    {items.map((item) => {
                      const idx = indexMap.get(item.id) ?? 0;
                      const selected = idx === safeIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          data-highlighted={selected ? "" : undefined}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => selectItem(item)}
                          className="item flex h-10 w-full items-center gap-2.5 px-2.5 text-left text-[13px] text-foreground transition-colors"
                        >
                          <span className="tile">
                            <Icon aria-hidden className="size-3.5 text-muted-foreground" />
                          </span>
                          <span className="max-w-1/2 shrink-0 truncate font-medium">{item.label}</span>
                          <span title={item.title} className="ml-auto min-w-0 truncate text-xs text-muted-foreground tabular-nums">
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
            Navigate
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Keys keys="enter" />
            Open
          </span>
        </span>
        {/* Every shortcut is one click from Search. */}
        <button type="button" onClick={onShortcuts} className="link inline-flex items-center gap-1.5">
          Keyboard shortcuts
          <Keys id="shortcuts" />
        </button>
      </div>
    </>
  );
}
