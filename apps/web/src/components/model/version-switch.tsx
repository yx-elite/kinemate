"use client";

import { type Person, type Revision, shownName, type Version, type VersionList } from "@kinemate/schema";
import { dateText, t } from "@kinemate/words";
import { cn } from "cn";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { ModulePage } from "@/components/app-shell/nav";
import { useBuilder } from "@/components/builder-state";
import { PulseDot } from "@/components/status-dot";
import { Tag } from "@/components/tag";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLinkItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { compareFilesHref, modulePageHref, type Viewing, versionsHref, viewingOf } from "@/lib/hrefs";
import { waitingFile } from "@/lib/waiting-file";
import { Keys } from "@/components/keys";
import { askToSaveVersion } from "@/lib/module-signals";

/** A STEP file of the module, as the switch lists it. */
export type StepFile = Pick<Revision, "id" | "fileName" | "importedAt" | "importedBy" | "waits">;

/** What the stage can show, for the switch: the module, the page, its STEP files and its versions. */
export type SwitchProps = {
  workspaceId: string;
  moduleId: string;
  /** The page of the stage you are on: choosing something else to see stays on it. */
  page: ModulePage;
  /** The saved version on the stage, if any. */
  version?: Version;
  /** The STEP file on the stage, and the one the module is on (`on`). */
  revision: string | null;
  on: string | null;
  /** The module's STEP files, newest first. */
  revisions: StepFile[];
  /** The module's versions, once read, and how to read them again. */
  versions: VersionList | undefined;
  onRead: () => void;
};

const DAY = { month: "short", day: "numeric" } as const;
const WHEN = { ...DAY, hour: "numeric", minute: "2-digit" } as const;
/** "Dec 17": all a row says of when, at its right. The rest shows when you point at the row. */
export const day = (at: string) => dateText(at, DAY);
/** "rev02 · Engineer A · 8 Dec, 09:45": what a row says when you point at it. The year is on the Versions page. */
export const byLine = (person: Person, at: string, from?: string) => [from, shownName(person), dateText(at, WHEN)].filter(Boolean).join(" · ");

/** How many versions the menu lists: the newest ones. The rest are on the Versions page. */
const NEWEST = 5;

/** The label of a group of rows in the menu. */
export const GROUP = "px-2 pt-1.5 pb-1 text-[11px] font-medium text-muted-foreground select-none";
/** A row's first column, which lines up down the menu: each number in the middle of its row. */
const LEAD = "flex w-11 shrink-0 items-center justify-center";

/**
 * The module's name on the 3D stage, which opens what the stage can show. The name leads; after it
 * comes only what matters: a green dot when the module has changes no version keeps, or, small and
 * grey, the saved version ("v001", read-only, as the stage's note says) or the other STEP file on the stage.
 * Its menu is one list with one mark: the newest versions, with a check on what the stage shows. The
 * version the module is just like leads to the module as it is now; a module with changes no version
 * keeps gets a row of its own on top. The STEP files are in a smaller menu, since a version already
 * brings its STEP file back. Choosing one stays on the page you are on. `lone` is the switch with
 * no bar around it, as on a phone: a raised button as tall as the builder's chip beside it, with
 * the STEP files in the same list, since a phone has no room beside a menu. In a narrow bar the
 * name gives way, down to a few letters; its label and the menu still say it all.
 */
export function VersionSwitch({ name, workspaceId, moduleId, page, version, revision, on, revisions, versions, onRead, lone }: SwitchProps & { name: string; lone?: boolean }) {
  const { canEdit } = useBuilder();
  const to = (viewing?: Viewing) => modulePageHref(page, workspaceId, moduleId, viewing);
  /** Another STEP file than the module's, with no version: the address named it. */
  const file = viewingOf(version?.id, revision, on).revision;
  const now = !version && !file;
  const live = versions?.live ?? null;
  const all = versions?.versions ?? [];
  // The newest few, and always the one on the stage and the one the module is just like now.
  const listed = all.filter((each, index) => index < NEWEST || each.id === version?.id || each.id === live);
  /** The module as it is now has changes no version keeps. */
  const changed = !live && all.length > 0;
  /** What the name says after it, only when it matters: the saved version or the other STEP file on the stage. */
  const other = version?.id ?? file;
  const files = <Files revisions={revisions} on={on} shown={version ? null : revision} to={to} />;
  const waiting = waitingFile(revisions, on);
  /** The STEP file to compare the one on the stage with: the module's own while it shows another, else the one that waits, else the newest other one. */
  const beside = revision !== on ? on : (waiting?.id ?? revisions.find(({ id }) => id !== on)?.id);
  const said = version ? t("model.switch.version", { version: version.id }) : file ? t("model.viewing.file", { revision: file }) : live ? t("model.switch.currentSameAs", { version: live }) : t(all.length > 0 ? "model.switch.currentChanged" : "model.switch.current");

  return (
    <DropdownMenu onOpenChange={(open) => open && onRead()}>
      <Tip label={`${name}\n${said}`}>
        <DropdownMenuTrigger render={<Button data-guide={waiting ? "versions" : "module"} variant={lone ? "raised" : "quiet"} size={lone ? "default" : "sm"} aria-label={t("model.switch.label", { module: name, shown: said })} className={cn("min-w-0 shrink text-foreground", lone ? "on-stage min-w-22 gap-1.5" : "gap-1 px-2")} />}>
          <span className="max-w-44 min-w-12 truncate text-(length:--fs-title) font-semibold tracking-[-0.01em]">{name}</span>
          {now && changed && (
            <span className="mx-1 shrink-0">
              <PulseDot state="ok" />
            </span>
          )}
          {other && <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">{other}</span>}
          <ChevronDown className="-mr-1 size-3.5! text-muted-foreground" />
        </DropdownMenuTrigger>
      </Tip>
      <DropdownMenuContent align="start" sideOffset={lone ? 4 : 8} aria-label={t("model.switch.menu")} className="w-76 max-w-[calc(100vw-1.5rem)]">
        <p className={GROUP}>{t("pages.versions")}</p>
        {/* The module as it is now gets a row of its own only while no version stands for it. */}
        {changed && (
          <Choice href={to()} current={now} title={t("model.switch.currentHint")}>
            <span className={LEAD}>
              <PulseDot state="ok" />
            </span>
            <Line title={t("model.switch.current")} aside={t("model.switch.changed")} />
          </Choice>
        )}
        {versions && all.length === 0 && <p className="px-2 pb-1.5 text-[13px] text-muted-foreground">{t("model.switch.none")}</p>}
        {listed.map((each) => (
          // The version the module is just like now stands for the module itself: it leads there, and you can change it.
          <Choice key={each.id} href={each.id === live ? to() : to({ version: each.id })} current={each.id === version?.id || (now && each.id === live)} title={`${each.note ?? t("versions.noNote")}\n${byLine(each.savedBy, each.savedAt, each.revision)}`}>
            <Id>{each.id}</Id>
            <Line title={each.note ?? t("versions.noNote")} faint={!each.note} aside={day(each.savedAt)} />
          </Choice>
        ))}
        {/* One STEP file is nothing to choose from: every version and the module are on it. */}
        {revisions.length > 1 &&
          (lone ? (
            <>
              <DropdownMenuSeparator />
              <p className={GROUP}>{t("model.switch.files")}</p>
              {files}
            </>
          ) : (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  {/* Only the file's name gives way. */}
                  <span className="shrink-0">{t("model.switch.files")}</span>
                  <span className="ml-auto min-w-0 truncate pl-6 text-xs text-muted-foreground">
                    <span className="tabular-nums">{revision}</span> {revisions.find((each) => each.id === revision)?.fileName}
                  </span>
                  <ChevronRight className="-mr-1 text-muted-foreground" />
                </DropdownMenuSubTrigger>
                <DropdownMenuContent side="right" align="start" sideOffset={0} alignOffset={-4} aria-label={t("model.switch.files")} className="w-68">
                  {files}
                </DropdownMenuContent>
              </DropdownMenuSub>
            </>
          ))}
        {/* Two STEP files beside each other: the way to update while a newer one waits, else only to look at. */}
        {revision && beside && (
          <DropdownMenuLinkItem render={<Link data-guide="compare" href={compareFilesHref(workspaceId, moduleId, revision, beside)} />}>
            {t("compare.openWith", { revision: beside })}
            {waiting?.id === beside && <span aria-hidden className="ml-auto size-2 rounded-full bg-busy-dot" />}
          </DropdownMenuLinkItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuLinkItem render={<Link href={versionsHref(workspaceId, moduleId)} />}>
          {t("model.switch.all")}
          {all.length > listed.length && <span className="ml-auto pl-6 text-xs text-muted-foreground">{all.length}</span>}
        </DropdownMenuLinkItem>
        {now && canEdit && (
          <DropdownMenuItem data-guide="save-version" onClick={askToSaveVersion}>
            {t("model.switch.save")}
            <Keys id="saveVersion" className="ml-auto pl-6 pointer-coarse:hidden" />
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The module's STEP files as rows: the one the module is on leads to the module as it is now, the others show that file alone. */
function Files({ revisions, on, shown, to }: { revisions: StepFile[]; on: string | null; shown: string | null; to: (viewing?: Viewing) => string }) {
  // One mark a row: the check on the file the stage shows, or "In use" on the module's own while the stage shows another.
  return revisions.map((each) => {
    const inUse = each.id === on && each.id !== shown;
    return (
      <Choice key={each.id} href={each.id === on ? to() : to({ revision: each.id })} current={each.id === shown} title={`${each.fileName}\n${byLine(each.importedBy, each.importedAt)}`}>
        <Id>{each.id}</Id>
        <Line title={each.fileName} aside={inUse ? undefined : day(each.importedAt)} />
        {inUse && <Tag className="font-sans">{t("model.switch.inUse")}</Tag>}
      </Choice>
    );
  });
}

/**
 * One thing the stage can show, as a menu row that leads there: one line, as tall as every menu row,
 * with its number, what it is and the day. Who made it and when shows when you point at it. The one
 * on the stage is raised, with a check.
 */
export function Choice({ href, current, title, children }: { href: string; current: boolean; title?: string; children: ReactNode }) {
  return (
    <DropdownMenuLinkItem render={<Link href={href} />} aria-current={current ? "true" : undefined} data-says={title} className="gap-2.5">
      {children}
      {/* The check has a place in every row, so the days stand in one column. */}
      <span className="-ml-1 flex w-4 shrink-0 justify-center">{current && <Check />}</span>
    </DropdownMenuLinkItem>
  );
}

/** The number that starts a row, such as "v003" or "rev02". */
export function Id({ children }: { children: string }) {
  return (
    <span className={LEAD}>
      <Tag className="w-full justify-center font-medium">{children}</Tag>
    </span>
  );
}

/** A row's one line: what it is, which gives way to "…", and a short word at its right, such as the day. A `faint` title stands for one that isn't there, such as "No note". */
export function Line({ title, faint, aside }: { title: string; faint?: boolean; aside?: string }) {
  return (
    <>
      <span className={cn("min-w-0 flex-1 truncate", faint && "text-muted-foreground")}>{title}</span>
      {aside && <span className="shrink-0 pl-2 text-xs text-muted-foreground tabular-nums">{aside}</span>}
    </>
  );
}
