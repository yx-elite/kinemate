"use client";

import { type Person, shownName, type Theme } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { BookOpen, Bug, ChevronsUpDown, CircleUser, GraduationCap, Info, Keyboard, RefreshCw, Settings, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { cn } from "cn";
import { ActionItem } from "@/components/action-menu";
import { ErrorNote } from "@/components/error-note";
import { askToStartGuide } from "@/components/guide/guide-dialog";
import { PersonAvatar } from "@/components/person-avatar";
import { SEGMENT_SM, segment } from "@/components/segmented";
import { useThumb } from "@/hooks/use-thumb";
import { useThemeChoice } from "@/components/settings/theme-picker";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePhone } from "@/hooks/use-phone";
import { restartToUpdate, useUpdateReady } from "@/lib/desktop";
import { DOCS_URL } from "@/lib/links";
import { showShortcuts } from "@/lib/shortcuts";
import { SideTip } from "./sidebar";
import { useFold } from "./app-shell";

/** You as the sidebar shows you, with this copy's version and its new-issue link. The helper fills it in. */
export type You = { person: Person; version: string; issueUrl: string };

/**
 * Your face at the foot of the sidebar, and your name while it is open. It opens your menu: your profile, Settings, the theme, help and About.
 * While the desktop app has a new version waiting, a dot stands on your face and the menu starts with Restart to update.
 */
export function ProfileMenu({ you: { person, version, issueUrl } }: { you: You }) {
  const pathname = usePathname();
  const phone = usePhone();
  const { folded } = useFold();
  const beside = !phone && folded;
  const { version: update } = useUpdateReady();
  const label = t(update ? "shell.profile.labelUpdate" : "shell.profile.label");
  return (
    <DropdownMenu>
      <SideTip label={label}>
        <DropdownMenuTrigger
          render={
            <button type="button" aria-label={label} aria-current={pathname.startsWith("/settings") ? "page" : undefined} className="side-row">
              <span className="relative grid size-9 place-items-center">
                {/* A little bigger than an icon, so the name stands as far from it as the names above from theirs. */}
                <PersonAvatar person={person} className="size-[22px] max-md:size-7" />
                {update && <span aria-hidden data-update-dot className="absolute top-1 right-1 box-content max-md:top-0.5 max-md:right-0.5 size-[7px] rounded-full border-2 border-app bg-primary" />}
              </span>
              <span className="side-words">
                <span className="min-w-0 flex-1 truncate">{shownName(person)}</span>
                <ChevronsUpDown aria-hidden size={14} className="shrink-0 text-muted-foreground" />
              </span>
            </button>
          }
        />
      </SideTip>
      <DropdownMenuContent side={phone ? "bottom" : beside ? "right" : "top"} align={phone || beside ? "end" : "start"} sideOffset={8} className="w-auto max-w-(--available-width) min-w-64">
        <div className="flex w-0 min-w-full items-center gap-2.5 p-2">
          <PersonAvatar person={person} className="size-9" />
          <div className="flex min-w-0 flex-col">
            <p className="truncate text-[13px] leading-5 font-medium">{shownName(person)}</p>
            <p className="truncate text-xs leading-4 text-muted-foreground">
              {t("shell.profile.who", { user: person.user, computer: person.computer })}
            </p>
          </div>
        </div>
        <DropdownMenuSeparator />
        {update && (
          <>
            <ActionItem action={{ label: t("shell.profile.restart"), icon: RefreshCw, onSelect: () => void restartToUpdate(), tag: update }} />
            <DropdownMenuSeparator />
          </>
        )}
        <ActionItem action={{ label: t("shell.profile.edit"), icon: CircleUser, href: "/settings/profile" }} />
        <ActionItem action={{ label: t("settings.title"), icon: Settings, href: "/settings", shortcut: "settings" }} />
        <ThemeRow />
        <DropdownMenuSeparator />
        <ActionItem action={{ label: t("shortcuts.panel.title"), icon: Keyboard, onSelect: () => showShortcuts(true), shortcut: "shortcuts" }} />
        <ActionItem action={{ label: t("guide.name"), icon: GraduationCap, onSelect: askToStartGuide }} />
        <ActionItem action={{ label: t("shell.profile.help"), icon: BookOpen, href: DOCS_URL }} />
        <ActionItem action={{ label: t("shell.profile.report"), icon: Bug, href: issueUrl }} />
        <DropdownMenuSeparator />
        <ActionItem action={{ label: t("shell.profile.about"), icon: Info, href: "/settings/about", hint: `v${version}` }} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const THEMES: Theme[] = ["light", "dark", "system"];

/** The theme, right in the menu. */
function ThemeRow() {
  const { theme, choose, error } = useThemeChoice();
  const { track, thumb, placed } = useThumb<HTMLDivElement>("[data-checked]", [theme]);
  return (
    <>
      <div className="flex h-8 items-center gap-2 px-2 text-[13px] whitespace-nowrap">
        <Sun size={14} className="shrink-0" />
        {t("shell.profile.theme")}
        <DropdownMenuRadioGroup ref={track} aria-label={t("shell.profile.theme")} value={theme} onValueChange={(next) => choose(next as Theme)} className="choices relative isolate ml-auto flex gap-0.5">
          {thumb}
          {THEMES.map((value) => (
            <DropdownMenuRadioItem key={value} value={value} className={cn(segment, SEGMENT_SM, "px-2 text-xs", placed && "segment-flat")}>
              {t(`shell.profile.themes.${value}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </div>
      <ErrorNote className="px-2 pb-1">{error}</ErrorNote>
    </>
  );
}
