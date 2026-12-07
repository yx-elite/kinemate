"use client";

import { SETTINGS_SECTIONS, type SettingsSlug } from "@/components/app-shell/nav";
import { PanelBody, PanelLink, PanelSoon, PanelTitle } from "@/components/app-shell/panel";

export function SettingsPanel({ current }: { current: SettingsSlug }) {
  return (
    <PanelBody>
      <PanelTitle>Settings</PanelTitle>
      {SETTINGS_SECTIONS.map(({ slug, label, icon, ready }) =>
        ready ? <PanelLink key={slug} href={`/settings/${slug}`} icon={icon} label={label} current={slug === current} /> : <PanelSoon key={slug} icon={icon} label={label} tag="Soon" />,
      )}
    </PanelBody>
  );
}
