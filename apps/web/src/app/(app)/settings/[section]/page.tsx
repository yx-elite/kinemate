import { KinemateError, settingsPath, tryLoadSettings } from "@kinemate/workspace";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { SETTINGS_SECTIONS, type SettingsSlug } from "@/components/app-shell/nav";
import { PageBody, PageHeader } from "@/components/page/page-header";
import { SettingsCard, SettingsProblem, SettingsRow } from "@/components/settings/settings-card";
import { ThemePicker } from "@/components/settings/theme-picker";
import packageJson from "../../../../../package.json";

type Section = { description: string; content: () => Promise<ReactNode> };

const SECTIONS: Partial<Record<SettingsSlug, Section>> = {
  appearance: {
    description: "How Kinemate looks on this computer.",
    content: async () => {
      const settings = await tryLoadSettings();
      if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
      return <ThemePicker saved={settings.theme} />;
    },
  },
  about: {
    description: "This copy of Kinemate.",
    content: async () => (
      <SettingsCard>
        <SettingsRow label="Version">{packageJson.version}</SettingsRow>
        <SettingsRow label="Licence">Apache 2.0</SettingsRow>
        <SettingsRow label="Settings file">
          <code className="font-mono text-[13px]">{settingsPath()}</code>
        </SettingsRow>
      </SettingsCard>
    ),
  },
};

export default async function SettingsSectionPage({ params }: PageProps<"/settings/[section]">) {
  const { section } = await params;
  const meta = SETTINGS_SECTIONS.find((s) => s.slug === section);
  const page = SECTIONS[section as SettingsSlug];
  if (!meta || !page) notFound();
  return (
    <PageBody>
      <PageHeader title={meta.label} description={page.description} />
      {await page.content()}
    </PageBody>
  );
}
