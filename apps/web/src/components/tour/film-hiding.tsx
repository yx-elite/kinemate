"use client";

import type { TourShot } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { ChevronDown, Eye, EyeOff, ScanEye, VideoOff } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";
import { Info } from "@/components/look/parts";
import type { MenuEntry } from "@/components/model/part-menu";
import { Tool } from "@/components/model/stage-tools";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuTrigger, noteClass } from "@/components/ui/dropdown-menu";
import { shortcutText, useMac } from "@/lib/shortcuts";
import type { HiddenRow } from "./hidden-rows";
import type { FilmHidingState, FilmScope } from "./use-film-hiding";

const SCOPES = ["tour", "shot"] as const satisfies readonly FilmScope[];
/** How many rows of a list show before the rest is one click away. */
const [LISTED, IN_MENU] = [3, 8];
/** How long the note after a change stays, in ms. */
const NOTE_MS = 7000;

/** In the title of the parts, in place of their count, while the stage shows the film: where the part you hide next is hidden, and a menu to change it. In a narrow panel its eye goes first, and its arrow only in a side at its slimmest: `@container/parts` is the room in that title. */
export function HideIn({ film }: { film: FilmHidingState }) {
  const nameOf = (scope: FilmScope) => t(`tour.hidden.scopes.${scope}`);
  const label = t("tour.hidden.in");
  return (
    <DropdownMenu>
      <Tool label={t("shell.chosen", { label, choice: nameOf(film.scope) })} side="bottom" render={<DropdownMenuTrigger disabled={film.locked} render={<button type="button" className="tag-menu card-fresh group @max-[222px]/parts:-mr-1.5" />} />}>
        <EyeOff aria-hidden className="hidden size-3 @min-[240px]/parts:block" />
        {nameOf(film.scope)}
        <ChevronDown aria-hidden className="hidden size-2.5 transition-transform duration-200 group-aria-expanded:rotate-180 @min-[222px]/parts:block" />
      </Tool>
      <DropdownMenuContent className="w-auto min-w-36">
        <p className={noteClass}>{label}</p>
        <DropdownMenuRadioGroup aria-label={label} value={film.scope} onValueChange={film.setScope}>
          {SCOPES.map((scope) => (
            <DropdownMenuCheckItem key={scope} value={scope} disabled={scope === "shot" && film.noShot}>
              <span className="flex-1">{nameOf(scope)}</span>
            </DropdownMenuCheckItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What the note over the film says after a change of what it hides, with a button that does the same in the other place instead. It goes by itself, but not while you point at it. */
export function HidingNote({ said }: { said: NonNullable<FilmHidingState["said"]> }) {
  const reduced = useReducedMotion() ?? false;
  const away = { opacity: 0, y: reduced ? 0 : -6 };
  const [pointed, setPointed] = useState(false);
  const done = useEffectEvent(() => said.done());
  const { key } = said;
  useEffect(() => {
    if (pointed) return;
    const timer = setTimeout(() => done(), NOTE_MS);
    return () => clearTimeout(timer);
  }, [key, pointed]);
  return (
    <motion.div initial={away} animate={{ opacity: 1, y: 0 }} exit={away} transition={{ duration: 0.2 }} onPointerEnter={() => setPointed(true)} onPointerLeave={() => setPointed(false)}>
      <div role="status" className={cn("menu on-stage pointer-events-auto flex h-9 items-center gap-3 pl-3 text-(length:--fs-row) whitespace-nowrap", said.swap ? "pr-1" : "pr-3")}>
        {said.words}
        {said.swap && (
          <Button variant="raised" size="sm" onClick={said.swap}>
            {said.instead}
          </Button>
        )}
      </div>
    </motion.div>
  );
}

/**
 * The hidden parts on a shot's card: those only it hides, then those the whole tour does. The eye of a row shows its
 * part again in this shot, and of one the tour hides also the other way. A long list shows its first rows, and
 * `onMore` leads to the rest: with none, they open here. Someone who only watches has no eyes.
 */
export function HiddenList({ film, shot, locked, onMore }: { film: FilmHidingState; shot: TourShot; locked: boolean; onMore?: () => void }) {
  const [all, setAll] = useState(false);
  const mac = useMac();
  const { own, tour, count } = film.of(shot);
  const rows = own.length + tour.length;
  const listed = all ? rows : LISTED;
  const more = rows - listed;
  const eyes = film.canEdit;
  const list = (title: string, shown: HiddenRow[], change: (row: HiddenRow) => void) =>
    shown.length > 0 && (
      <div role="list" aria-label={title} className="flex flex-col">
        <span aria-hidden className="pt-0.5 pb-px text-(length:--fs-note) leading-4 text-muted-foreground">
          {title}
        </span>
        {shown.map((row) => (
          <Row key={row.key} row={row} off={locked} onChange={eyes ? () => change(row) : undefined} />
        ))}
      </div>
    );
  return (
    <section aria-label={t("tour.hidden.title")} className="flex flex-col">
      <div className="flex min-h-8 items-center gap-0.5">
        <span className="font-medium">{t("tour.hidden.title")}</span>
        {eyes && <Info label={t("tour.hidden.title")}>{t("tour.hidden.info", { key: shortcutText("hide", mac) })}</Info>}
        {rows !== 1 && <span className="ml-auto text-right text-muted-foreground tabular-nums">{rows === 0 ? t("tour.hidden.nothing") : t("counts.parts", { count })}</span>}
      </div>
      {list(t("tour.hidden.onlyShot"), own.slice(0, listed), (row) => film.change(row.paths, false, "shot", shot.id))}
      {list(t("tour.hidden.scopes.tour"), tour.slice(0, Math.max(0, listed - own.length)), (row) => film.change(row.paths, row.shown === true, "shot", shot.id))}
      {more > 0 && (
        <Button variant="link" size="sm" onClick={onMore ?? (() => setAll(true))} className="h-6 self-start px-0 text-(length:--fs-row)">
          {t("tour.hidden.more", { count: more })}
        </Button>
      )}
    </section>
  );
}

/** One row of that list, as slim as a row of the parts tree. */
function Row({ row: { label, amount, shown }, off, onChange }: { row: HiddenRow; off: boolean; onChange?: () => void }) {
  return (
    <div role="listitem" aria-label={label} data-says={label} className={cn("tree-row group/hidden relative -mx-1.5 flex h-6 items-center gap-1.5 pl-1.5 pointer-coarse:h-8", onChange ? "pr-1" : "pr-1.5")}>
      <span className={cn("min-w-0 flex-1 truncate", !shown && "text-muted-foreground")}>{label}</span>
      <span className="shrink-0 text-right text-(length:--fs-note) text-muted-foreground tabular-nums">{shown ? t("tour.hidden.shownHere") : amount}</span>
      {onChange && (
        <Button variant="quiet" size="icon-sm" disabled={off} aria-label={t(shown ? "tour.hidden.hideHere" : "tour.hidden.showHere", { part: label })} onClick={onChange} className="size-5 pointer-coarse:size-8 [&_svg:not([class*='size-'])]:size-3">
          {/* The eye says how it is, and while you point at it what a click does. */}
          {shown ? <Eye /> : <EyeOff className="group-hover/hidden:hidden" />}
          {!shown && <Eye className="hidden group-hover/hidden:block" />}
        </Button>
      )}
    </div>
  );
}

/** The rows of a part's menu that hide it in the film, or show it, while the stage shows that. Several paths are copies of one part. The H key does the one of the scope you chose. */
export function filmRows(film: FilmHidingState, paths: readonly string[]): MenuEntry[] {
  if (!film.canEdit) return [];
  const hidden = paths.every(film.shown.isHidden);
  const count = paths.length;
  return SCOPES.map((scope) => ({
    id: `film-${scope}`,
    label: count > 1 ? t(hidden ? `tour.hidden.showAll.${scope}` : `tour.hidden.hideAll.${scope}`, { count }) : t(hidden ? `tour.hidden.show.${scope}` : `tour.hidden.hide.${scope}`),
    icon: hidden ? Eye : EyeOff,
    ...(count === 1 && scope === film.scope && { shortcut: "hide" as const }),
    disabled: film.locked || (scope === "shot" && film.noShot),
    onClick: () => film.change(paths, !hidden, scope),
  }));
}

/** The row "Hide in film" of a part's menu in Free view: hides the part in the whole tour `name`, or in the shot at the playhead, without going there. A check says where it is hidden already. */
export function hideInFilm(film: FilmHidingState, paths: readonly string[], name: string, numberOf: (shot: string) => number): MenuEntry {
  const shot = film.shotNow();
  const row = (scope: FilmScope, hidden: boolean, detail?: string) => ({
    id: scope,
    label: t(`tour.hidden.scopes.${scope}`),
    detail,
    on: hidden,
    disabled: film.locked || (scope === "shot" && shot === null),
    onClick: () => {
      if (film.change(paths, !hidden, scope, shot)) toast(t(hidden ? `tour.hidden.notes.shown.${scope}` : `tour.hidden.notes.hidden.${scope}`));
    },
  });
  return {
    label: t("tour.hidden.film"),
    icon: VideoOff,
    sub: [row("tour", film.allHidden(paths), name), row("shot", shot !== null && film.allHidden(paths, shot), shot === null ? undefined : t("tour.hidden.shotNumber", { number: numberOf(shot) }))],
  };
}

/** The row "Hidden" of a tour's menu: what the whole tour hides, each to show again, and the ways to change it all at once. Someone who only watches reads it. `onMore` leads to a list of all of it: with none, the menu has them all. */
export function hiddenInTour(film: FilmHidingState, edits: boolean, onMore?: () => void): MenuEntry {
  const { rows, count } = film.ofTour;
  const { count: mine } = film.mine;
  const shown = onMore ? rows.slice(0, IN_MENU) : rows;
  const listed: MenuEntry[] = shown.map((row) => ({
    id: row.key,
    label: row.label,
    icon: EyeOff,
    detail: row.amount || t("counts.parts", { count: row.parts }),
    ...(edits ? { pointed: { icon: Eye, detail: t("tour.hidden.showOne") }, onClick: () => void film.change(row.paths, false, "tour") } : { disabled: true }),
  }));
  const more: MenuEntry[] = rows.length > shown.length ? [{ label: t("tour.hidden.more", { count: rows.length - shown.length }), onClick: onMore }] : [];
  const change: MenuEntry[] = [
    { label: t("tour.hidden.useMine"), icon: ScanEye, detail: mine > 0 ? t("counts.parts", { count: mine }) : t("tour.hidden.none"), disabled: mine === 0, ...(mine === 0 && rows.length === 0 && { note: t("tour.hidden.noneYet") }), onClick: film.takeMine },
    ...(rows.length > 0 ? [{ label: t("tour.hidden.showEverything"), icon: Eye, onClick: film.showAll }] : []),
  ];
  return {
    label: t("tour.hidden.title"),
    icon: EyeOff,
    detail: rows.length > 0 ? t("counts.parts", { count }) : t("tour.hidden.nothing"),
    disabled: !edits && rows.length === 0,
    sub: [...listed, ...more, ...(edits ? [...(rows.length > 0 ? (["line"] as const) : []), ...change] : [])],
  };
}
