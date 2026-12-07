import { KinemateError, settingsPath, tryLoadSettings } from "@kinemate/workspace";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Frame } from "@/components/app-shell/frame";
import { SETTINGS_SECTIONS, type SettingsSlug } from "@/components/app-shell/nav";
import { PageBody, PageHeader } from "@/components/page/page-header";
import { SettingsPanel } from "@/components/panels/settings-panel";
import { SettingsCard, SettingsProblem, SettingsRow } from "@/components/settings/settings-card";
import { ThemePicker } from "@/components/settings/theme-picker";
import packageJson from "../../../../../package.json";
import { WorkspacesSection } from "../sections/workspaces";

type Section = { description: string; content: () => Promise<ReactNode> };

const SECTIONS: Partial<Record<SettingsSlug, Section>> = {
  workspaces: {
    description: "Where new workspaces go, and the list of workspaces you opened.",
    content: WorkspacesSection,
  },
  appearance: {
    description: "How Kinemate looks on this computer.",
    content: async () => {
      const settings = await tryLoadSettings();
      if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
      return (
        <SettingsCard>
          <SettingsRow label="Theme">
            <ThemePicker saved={settings.theme} />
          </SettingsRow>
        </SettingsCard>
      );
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
    <Frame panel={<SettingsPanel current={meta.slug} />} crumbs={[{ label: "Settings", href: "/settings" }, { label: meta.label }]}>
      <PageBody>
        <PageHeader title={meta.label} description={page.description} />
        {await page.content()}
      </PageBody>
    </Frame>
  );
}
