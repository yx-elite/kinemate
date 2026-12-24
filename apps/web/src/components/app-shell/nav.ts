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

export const SETTINGS_SECTIONS = [
  { slug: "profile", label: "Profile", icon: UserIcon },
  { slug: "ai", label: "AI settings", icon: SparklesIcon },
  { slug: "voice", label: "Voice", icon: MicIcon },
  { slug: "usage", label: "Usage", icon: ChartColumnIncreasingIcon },
  { slug: "workspaces", label: "Workspaces", icon: FolderOpenIcon },
  { slug: "appearance", label: "Appearance", icon: SunIcon },
  { slug: "about", label: "About", icon: InfoIcon },
] as const;

export type SettingsSlug = (typeof SETTINGS_SECTIONS)[number]["slug"];

/** The module pages you can open, in panel order. */
export const MODULE_PAGES = [
  { page: "overview", label: "Overview", icon: LayoutGridIcon },
  { page: "model", label: "Model", icon: BoxIcon },
  { page: "look", label: "Look", icon: PaletteIcon },
  { page: "motion", label: "Motion", icon: SparklesIcon },
  { page: "versions", label: "Versions", icon: HistoryIcon },
] as const;

export type ModulePage = (typeof MODULE_PAGES)[number]["page"];
