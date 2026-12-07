import { Info } from "lucide-react";
import { type AnimatedIcon, still } from "@/components/still-icon";
import { FolderOpenIcon } from "@/components/icons/folder-open";
import { HomeIcon } from "@/components/icons/home";
import { PlusIcon } from "@/components/icons/plus";
import { SparklesIcon } from "@/components/icons/sparkles";
import { SunIcon } from "@/components/icons/sun";

export type NavItem = {
  label: string;
  icon: AnimatedIcon;
  /** Missing while the item is not built yet. The panel then shows it greyed out. */
  href?: string;
  /** Actions get a plain tile. Places get the carbon and lime tile. */
  action?: boolean;
};

export type PanelSpec = { title: string; items: NavItem[] };

export const SETTINGS_SECTIONS = [
  { slug: "ai", label: "AI provider", icon: SparklesIcon, ready: false },
  { slug: "workspaces", label: "Workspaces", icon: FolderOpenIcon, ready: false },
  { slug: "appearance", label: "Appearance", icon: SunIcon, ready: true },
  { slug: "about", label: "About", icon: still(Info), ready: true },
] as const;

export type SettingsSlug = (typeof SETTINGS_SECTIONS)[number]["slug"];

const HOME: PanelSpec = {
  title: "Kinemate",
  items: [
    { label: "Home", icon: HomeIcon, href: "/" },
    { label: "New workspace", icon: PlusIcon, action: true },
    { label: "Open folder", icon: FolderOpenIcon, action: true },
  ],
};

const SETTINGS: PanelSpec = {
  title: "Settings",
  items: SETTINGS_SECTIONS.map(({ slug, label, icon, ready }) => ({
    label,
    icon,
    action: true,
    href: ready ? `/settings/${slug}` : undefined,
  })),
};

/** What the panel shows for a page. */
export function panelFor(pathname: string): PanelSpec {
  return pathname.startsWith("/settings") ? SETTINGS : HOME;
}

/** The breadcrumb trail for a page, such as ["Settings", "Appearance"]. */
export function crumbsFor(pathname: string): string[] {
  const panel = panelFor(pathname);
  const current = panel.items.find((item) => item.href === pathname);
  if (panel === HOME) return [current?.label ?? "Home"];
  return current ? [panel.title, current.label] : [panel.title];
}
