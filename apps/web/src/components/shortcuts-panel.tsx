"use client";

import { t } from "@kinemate/words";
import { useRef, useState } from "react";
import { cn } from "cn";
import { DialogHeading } from "@/components/app-dialog";
import { Keys } from "@/components/keys";
import { Dialog, DialogBody, DialogContent, DialogSheet } from "@/components/ui/dialog";
import { useDesktop } from "@/lib/desktop";
import { type Area, shortcutPage, shortcutsOf, showShortcuts, useShortcut, useShortcutNames, useShortcutsOpen } from "@/lib/shortcuts";

/** The groups of the page you are on stand first, then those that work on every page. */
function groupsOf(page: { areas: readonly Area[] } | null, desktop: boolean) {
  const areas: Area[] = [...(page?.areas ?? []), "everywhere", "tabs"];
  return areas.map((area) => ({ area, ids: shortcutsOf(area, desktop) })).filter((group) => group.ids.length > 0);
}

/** Splits the groups over two columns of about the same height, in their order: a group's title counts as one row. */
function columnsOf<G extends { ids: unknown[] }>(groups: G[]): G[][] {
  const rows = (some: G[]) => some.reduce((sum, group) => sum + group.ids.length + 1, 0);
  const half = rows(groups) / 2;
  const cut = groups.findIndex((_, at) => rows(groups.slice(0, at + 1)) >= half) + 1;
  return [groups.slice(0, cut), groups.slice(cut)].filter((column) => column.length > 0);
}

/**
 * The shortcuts panel: every shortcut from `lib/shortcuts.ts`, the ones of the page you are on
 * first. "?" opens it on any page, and so do your menu and Search. It stands once, in the app's shell.
 */
export function ShortcutsPanel() {
  const open = useShortcutsOpen();
  const desktop = useDesktop() !== null;
  const nameOf = useShortcutNames();
  // The page is read when the panel opens: it never changes while the panel is up.
  const [page, setPage] = useState<ReturnType<typeof shortcutPage>>(null);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setPage(shortcutPage(window.location.pathname, window.location.search));
  }
  useShortcut("shortcuts", () => showShortcuts(true));
  // The panel itself takes the focus, not its close button: nothing in it waits for a key.
  const popup = useRef<HTMLDivElement>(null);
  const groups = groupsOf(page, desktop);
  const columns = page ? columnsOf(groups) : [groups];
  return (
    <Dialog open={open} onOpenChange={showShortcuts}>
      <DialogContent ref={popup} initialFocus={popup} className={columns.length > 1 ? "sm:max-w-[720px]" : "sm:max-w-[400px]"}>
        <DialogSheet>
          <DialogHeading title={t("shortcuts.panel.title")} description={page ? t("shortcuts.panel.thisPage", { page: t(`pages.${page.page}`) }) : t("shortcuts.panel.everyPage")} />
          <DialogBody className={cn("gap-x-8 gap-y-0 pt-2", columns.length > 1 && "sm:grid-cols-2")}>
            {columns.map((column, at) => (
              <div key={at} className="grid content-start gap-2">
                {column.map(({ area, ids }) => (
                  <section key={area} aria-label={t(`shortcuts.areas.${area}`)}>
                    <h3 className="flex h-7 items-center text-xs font-medium text-muted-foreground">{t(`shortcuts.areas.${area}`)}</h3>
                    <dl>
                      {ids.map((id) => (
                        <div key={id} className="flex h-8 items-center justify-between gap-4 text-[13px]">
                          <dt className="truncate">{nameOf(id)}</dt>
                          <dd>
                            <Keys id={id} />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}
              </div>
            ))}
          </DialogBody>
        </DialogSheet>
      </DialogContent>
    </Dialog>
  );
}
