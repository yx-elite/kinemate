"use client";

import { DEFAULT_SETTINGS, type Person, shownName, Theme } from "@kinemate/schema";
import { BookOpen, Bug, CircleUser, Info, Keyboard, RefreshCw, Settings, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { cn } from "cn";
import { ActionItem } from "@/components/action-menu";
import { ErrorNote } from "@/components/error-note";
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
import { RailTip, railButton } from "./rail";

/** You as the rail shows you, with this copy's version and its new-issue link. The helper fills it in. */
export type You = { person: Person; version: string; issueUrl: string };

const LABEL = "Your profile and settings";

/**
 * Your face at the bottom of the rail. It opens your menu: your profile, Settings, the theme, help and About.
 * While the desktop app has a new version waiting, a dot stands on your face and the menu starts with Restart to update.
 */
export function ProfileMenu({ you: { person, version, issueUrl } }: { you: You }) {
  const pathname = usePathname();
  const phone = usePhone();
  const { version: update } = useUpdateReady();
  const label = update ? `${LABEL}: update ready` : LABEL;
  return (
    <>
      <DropdownMenu>
        <RailTip label={label}>
          <DropdownMenuTrigger
            render={
              <button type="button" aria-label={label} aria-current={pathname.startsWith("/settings") ? "page" : undefined} className={cn(railButton, "relative")}>
                <PersonAvatar person={person} className="size-7" />
                {update && <span aria-hidden data-update-dot className="absolute top-0.5 right-0.5 box-content size-[7px] rounded-full border-2 border-app bg-primary" />}
              </button>
            }
          />
        </RailTip>
        <DropdownMenuContent side={phone ? "bottom" : "right"} align="end" sideOffset={8} className="w-64">
          <div className="flex items-center gap-2.5 p-2">
            <PersonAvatar person={person} className="size-9" />
            <div className="flex min-w-0 flex-col">
              <p className="truncate text-[13px] leading-5 font-medium">{shownName(person)}</p>
              <p className="truncate text-xs leading-4 text-muted-foreground">
                {person.user} on {person.computer}
              </p>
            </div>
          </div>
          <DropdownMenuSeparator />
          {update && (
            <>
              <ActionItem action={{ label: "Restart to update", icon: RefreshCw, onSelect: () => void restartToUpdate(), tag: update }} />
              <DropdownMenuSeparator />
            </>
          )}
          <ActionItem action={{ label: "Edit profile", icon: CircleUser, href: "/settings/profile" }} />
          <ActionItem action={{ label: "Settings", icon: Settings, href: "/settings", shortcut: "settings" }} />
          <ThemeRow />
          <DropdownMenuSeparator />
          <ActionItem action={{ label: "Keyboard shortcuts", icon: Keyboard, onSelect: () => showShortcuts(true), shortcut: "shortcuts" }} />
          <ActionItem action={{ label: "Help and docs", icon: BookOpen, href: DOCS_URL }} />
          <ActionItem action={{ label: "Report a problem", icon: Bug, href: issueUrl }} />
          <DropdownMenuSeparator />
          <ActionItem action={{ label: "About Kinemate", icon: Info, href: "/settings/about", hint: `v${version}` }} />
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

const THEME_CHOICES: { value: Theme; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Auto" },
];

/** The theme, right in the menu. The menu opens fresh each time, so it starts from the page's own theme. */
function ThemeRow() {
  const { theme, choose, error } = useThemeChoice(Theme.catch(DEFAULT_SETTINGS.theme).parse(document.documentElement.dataset.theme));
  const { track, thumb, placed } = useThumb<HTMLDivElement>("[data-checked]", [theme]);
  return (
    <>
      <div className="flex h-8 items-center gap-2 px-2 text-[13px]">
        <Sun size={14} className="shrink-0" />
        Theme
        <DropdownMenuRadioGroup ref={track} aria-label="Theme" value={theme} onValueChange={(next) => void choose(next as Theme)} className="choices relative isolate ml-auto flex gap-0.5">
          {thumb}
          {THEME_CHOICES.map(({ value, label }) => (
            <DropdownMenuRadioItem key={value} value={value} className={cn(segment, SEGMENT_SM, "px-2 text-xs", placed && "segment-flat")}>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </div>
      <ErrorNote className="px-2 pb-1">{error}</ErrorNote>
    </>
  );
}
