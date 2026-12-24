"use client";

import { t } from "@kinemate/words";
import { settingsSections, type SettingsSlug } from "@/components/app-shell/nav";
import { PanelBody, PanelLabel, PanelLink } from "@/components/app-shell/panel";

export function SettingsPanel({ current }: { current: SettingsSlug }) {
  return (
    <PanelBody name="settings">
      <PanelLabel>{t("settings.title")}</PanelLabel>
      {settingsSections().map(({ slug, label, icon }) => (
        <PanelLink key={slug} href={`/settings/${slug}`} icon={icon} label={label} current={slug === current} />
      ))}
    </PanelBody>
  );
}
