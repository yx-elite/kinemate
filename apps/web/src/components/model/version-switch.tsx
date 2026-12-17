"use client";

import { type Person, type Revision, shownName, type Version, type VersionList } from "@kinemate/schema";
import { cn } from "cn";
import { Check, ChevronDown, ChevronRight, CircleDot, Eye, FileBox, History, Save } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { ModulePage } from "@/components/app-shell/nav";
import { useBuilder } from "@/components/builder-state";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLinkItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CurrentTag } from "@/components/workspace/record-row";
import { modulePageHref, type Viewing, versionsHref } from "@/lib/hrefs";
import { useMac, versionKeys } from "@/lib/shortcuts";
import { askToSaveVersion } from "@/lib/version-signals";

/** A STEP file of the module, as the switch lists it. */
export type StepFile = Pick<Revision, "id" | "fileName" | "importedAt" | "importedBy">;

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

const WHEN = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
/** "rev02 · Engineer A · 8 Dec, 09:45": a row's second line, short enough for a menu. The year is on the Versions page. */
const byLine = (person: Person, at: string, from?: string) => [from, shownName(person), WHEN.format(new Date(at))].filter(Boolean).join(" · ");

/** How many versions the menu lists: the newest ones. The rest are on the Versions page. */
const NEWEST = 5;

/** The label of a group of rows in the menu. */
const GROUP = "px-2 pt-1.5 pb-1 text-[11px] font-medium text-muted-foreground select-none";
/** A row of two lines: what it is, then who made it and when. Its first column lines up down the menu. */
const ROW = "h-auto items-start gap-2.5 py-1.5";
const LEAD = "mt-px flex w-11 shrink-0 justify-center";

/**
 * The switch beside the module's name on the 3D stage. It always says what the stage shows: the
 * module as it is now ("Current", with the version that keeps it just so, or "changed"), a saved version
 * (read-only), or another of its STEP files. Its menu leads to the others: Current, the newest versions,
 * and the STEP files in a smaller menu, since a version already brings its STEP file back. Choosing
 * one stays on the page you are on. `lone` is the switch with no bar around it, as on a phone: a
 * raised button as tall as the builder's chip beside it, with the STEP files in the same list,
 * since a phone has no room beside a menu. A narrow window leaves out the chip's second word; its
 * name and the menu still say it.
 */
export function VersionSwitch({ workspaceId, moduleId, page, version, revision, on, revisions, versions, onRead, lone }: SwitchProps & { lone?: boolean }) {
  const { canEdit } = useBuilder();
  const mac = useMac();
  const to = (viewing?: Viewing) => modulePageHref(page, workspaceId, moduleId, viewing);
  /** Another STEP file than the module's, with no version: the address named it. */
  const file = !version && revision !== null && revision !== on ? revision : undefined;
  const now = !version && !file;
  const live = versions?.live ?? null;
  const all = versions?.versions ?? [];
  // The newest few, and always the one on the stage and the one the module is just like now.
  const listed = all.filter((each, index) => index < NEWEST || each.id === version?.id || each.id === live);
  const chip = version ? { icon: <Eye />, name: version.id, more: "Read-only" } : file ? { icon: <FileBox />, name: file, more: "STEP file" } : { name: "Current", more: live ?? (all.length > 0 ? "Changed" : undefined) };
  const said = version ? `Viewing ${version.id}, read-only` : file ? `Viewing STEP file ${file}` : live ? `Current, same as ${live}` : all.length > 0 ? "Current, with changes no version keeps" : "Current";

  return (
    <DropdownMenu onOpenChange={(open) => open && onRead()}>
      <DropdownMenuTrigger render={<Button variant={lone ? "raised" : "quiet"} size={lone ? "default" : "sm"} aria-label={`Showing: ${said}`} className={cn("shrink text-foreground", lone && "on-stage")} />}>
        {chip.icon}
        <span className={cn("shrink-0", now ? "font-medium" : "font-mono text-xs font-medium")}>{chip.name}</span>
        {chip.more && <span className={cn("truncate font-normal text-muted-foreground max-lg:hidden", now && live && "font-mono text-xs")}>{chip.more}</span>}
        <ChevronDown className="-mr-0.5 size-3.5! text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={lone ? 4 : 8} aria-label="What the stage shows" className="w-84 max-w-[calc(100vw-1.5rem)]">
        <Choice href={to()} current={now} className={ROW}>
          <span className={cn(LEAD, "pt-0.5 text-muted-foreground")}>
            <CircleDot />
          </span>
          <Lines title="Current" detail={live ? `The module as it is now, same as ${live}` : all.length > 0 ? "With changes no version keeps yet" : "The module as it is now"} />
        </Choice>
        <DropdownMenuSeparator />
        <p className={GROUP}>Versions</p>
        {versions && all.length === 0 && <p className="px-2 pb-1.5 text-[13px] text-muted-foreground">No versions yet. Save one to go back to it later.</p>}
        {listed.map((each) => (
          <Choice key={each.id} href={to({ version: each.id })} current={each.id === version?.id} className={ROW}>
            <Id>{each.id}</Id>
            <Lines title={each.note ?? "No note"} faint={!each.note} detail={byLine(each.savedBy, each.savedAt, each.revision)} />
            {each.id === live && <CurrentTag />}
          </Choice>
        ))}
        {/* One STEP file is nothing to choose from: every version and the module are on it. */}
        {revisions.length > 1 &&
          (lone ? (
            <>
              <DropdownMenuSeparator />
              <p className={GROUP}>STEP files</p>
              <Files revisions={revisions} on={on} shown={version ? null : revision} to={to} />
            </>
          ) : (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <FileBox className="text-muted-foreground" />
                  STEP files
                  <span className="ml-auto pl-6 font-mono text-xs text-muted-foreground">{revision}</span>
                  <ChevronRight className="text-muted-foreground" />
                </DropdownMenuSubTrigger>
                <DropdownMenuContent side="right" align="start" sideOffset={0} alignOffset={-4} aria-label="STEP files" className="w-72">
                  <Files revisions={revisions} on={on} shown={version ? null : revision} to={to} />
                </DropdownMenuContent>
              </DropdownMenuSub>
            </>
          ))}
        <DropdownMenuSeparator />
        <DropdownMenuLinkItem render={<Link href={versionsHref(workspaceId, moduleId)} />}>
          <History className="text-muted-foreground" />
          All versions
          {all.length > listed.length && <span className="ml-auto pl-6 text-xs text-muted-foreground">{all.length}</span>}
        </DropdownMenuLinkItem>
        {now && canEdit && (
          <DropdownMenuItem onClick={askToSaveVersion}>
            <Save className="text-muted-foreground" />
            Save version…
            <kbd className="ml-auto pl-6 font-sans text-xs text-muted-foreground pointer-coarse:hidden">{versionKeys(mac)}</kbd>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The module's STEP files as rows: the one the module is on leads to the module as it is now, the others show that file alone. */
function Files({ revisions, on, shown, to }: { revisions: StepFile[]; on: string | null; shown: string | null; to: (viewing?: Viewing) => string }) {
  return revisions.map((each, index) => (
    <Choice key={each.id} href={each.id === on ? to() : to({ revision: each.id })} current={each.id === shown} className={ROW}>
      <Id>{each.id}</Id>
      <Lines title={each.fileName} detail={byLine(each.importedBy, each.importedAt)} />
      {each.id === on ? <Tag className="font-sans">In use</Tag> : index === 0 && <Tag className="font-sans">Newest</Tag>}
    </Choice>
  ));
}

/** One thing the stage can show, as a menu row that leads there. The one on the stage is raised, with a check. */
function Choice({ href, current, className, children }: { href: string; current: boolean; className?: string; children: ReactNode }) {
  return (
    <DropdownMenuLinkItem render={<Link href={href} />} aria-current={current ? "true" : undefined} className={className}>
      {children}
      {current && <Check className="mt-0.5" />}
    </DropdownMenuLinkItem>
  );
}

/** The number that starts a row, such as "v003" or "rev02". */
function Id({ children }: { children: string }) {
  return (
    <span className={LEAD}>
      <Tag className="w-full justify-center font-medium">{children}</Tag>
    </span>
  );
}

/** A row's two lines. A `faint` title stands for one that isn't there, such as "No note". */
function Lines({ title, faint, detail }: { title: string; faint?: boolean; detail: string }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col">
      <span className={cn("truncate", faint && "text-muted-foreground")}>{title}</span>
      <span className="truncate text-xs text-muted-foreground">{detail}</span>
    </span>
  );
}
