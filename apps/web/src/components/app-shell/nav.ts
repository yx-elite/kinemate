import { t } from "@kinemate/words";
import { BoxIcon } from "@/components/icons/box";
import { ChartColumnIncreasingIcon } from "@/components/icons/chart-column-increasing";
import { FolderOpenIcon } from "@/components/icons/folder-open";
import { HistoryIcon } from "@/components/icons/history";
import { InfoIcon } from "@/components/icons/info";
import { LayoutGridIcon } from "@/components/icons/layout-grid";
import { MicIcon } from "@/components/icons/mic";
import { PaletteIcon } from "@/components/icons/palette";
import { SparklesIcon } from "@/components/icons/sparkles";
import { SunIcon } from "@/components/icons/sun";
import { UserIcon } from "@/components/icons/user";

/** The pages of Settings, in panel order. */
export const settingsSections = () =>
  [
    { slug: "profile", label: t("settings.profile.name"), icon: UserIcon },
    { slug: "ai", label: t("settings.ai.name"), icon: SparklesIcon },
    { slug: "voice", label: t("settings.voice.name"), icon: MicIcon },
    { slug: "usage", label: t("settings.usage.name"), icon: ChartColumnIncreasingIcon },
    { slug: "workspaces", label: t("settings.workspaces.name"), icon: FolderOpenIcon },
    { slug: "appearance", label: t("settings.appearance.name"), icon: SunIcon },
    { slug: "about", label: t("settings.about.name"), icon: InfoIcon },
  ] as const;

export type SettingsSlug = ReturnType<typeof settingsSections>[number]["slug"];

/** The module pages you can open, in panel order. */
export const MODULE_PAGES = [
  { page: "overview", label: "Overview", icon: LayoutGridIcon },
  { page: "model", label: "Model", icon: BoxIcon },
  { page: "look", label: "Look", icon: PaletteIcon },
  { page: "motion", label: "Motion", icon: SparklesIcon },
  { page: "versions", label: "Versions", icon: HistoryIcon },
] as const;

export type ModulePage = (typeof MODULE_PAGES)[number]["page"];
