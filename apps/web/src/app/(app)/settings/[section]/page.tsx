import { KinemateError, settingsPath, tryLoadSettings } from "@kinemate/workspace";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Frame } from "@/components/app-shell/frame";
import { SETTINGS_SECTIONS, type SettingsSlug } from "@/components/app-shell/nav";
import { PageBody, PageHeader } from "@/components/page/page-header";
import { SettingsPanel } from "@/components/panels/settings-panel";
import { SettingsCard, SettingsProblem, SettingsRow } from "@/components/settings/settings-card";
import { PanelPlacesPicker, TextSizeChoice } from "@/components/settings/panel-places";
import { SeeThroughSwitch } from "@/components/settings/see-through";
import { ThemePicker } from "@/components/settings/theme-picker";
import { ArrowUpRight } from "lucide-react";
import { GithubMark } from "@/components/icons/github-mark";
import { AGENT } from "@/lib/agent";
import { REPO_URL } from "@/lib/links";
import { REPORT_PROBLEM_URL, VERSION } from "@/server/about";
import { AiProviderSection } from "../sections/ai-provider";
import { UsageSection } from "../sections/usage";
import { VoiceSection } from "../sections/voice";
import { ProfileSection } from "../sections/profile";
import { WorkspacesSection } from "../sections/workspaces";

type Section = { description: string; content: () => Promise<ReactNode> };

const SECTIONS: Partial<Record<SettingsSlug, Section>> = {
  profile: {
    description: "How teammates see you in the workspaces you share.",
    content: ProfileSection,
  },
  ai: {
    description: `Which AI runs ${AGENT}, whether it works, and what it costs.`,
    content: AiProviderSection,
  },
  voice: {
    description: `Talk to ${AGENT} instead of typing: the speech model, the microphone and your words.`,
    content: VoiceSection,
  },
  usage: {
    description: "Every AI run on this computer, by day and by provider, with what each cost. Teammates never see them.",
    content: UsageSection,
  },
  workspaces: {
    description: "Where new workspaces go, the workspaces you opened, and the copies on this computer.",
    content: WorkspacesSection,
  },
  appearance: {
    description: "How Kinemate looks on this computer.",
    content: async () => {
      const settings = await tryLoadSettings();
      if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
      return (
        <SettingsCard title="Display" description="Theme, panels and text size.">
          <SettingsRow label="Theme" description="Applies right away on this computer.">
            <ThemePicker saved={settings.theme} />
          </SettingsRow>
          <SettingsRow label="See-through" description="Frosted cards over the 3D view. Off is lighter." action={<SeeThroughSwitch />} />
          <SettingsRow label="Panels" description="Where they stand on the 3D pages. Drag a title or a name to move one.">
            <PanelPlacesPicker />
          </SettingsRow>
          <SettingsRow label="Text size" description="The words in the panels beside the 3D view." action={<TextSizeChoice />} />
        </SettingsCard>
      );
    },
  },
  about: {
    description: "This copy of Kinemate.",
    content: async () => (
      <SettingsCard title="Application" description="Version, licence, and where settings are stored.">
        <SettingsRow label="Version">{VERSION}</SettingsRow>
        <SettingsRow label="Licence">Apache 2.0</SettingsRow>
        <SettingsRow label="Source code">
          <ExternalLink href={REPO_URL}>
            <GithubMark />
            yx-elite/kinemate
          </ExternalLink>
        </SettingsRow>
        <SettingsRow label="Report a problem">
          <ExternalLink href={REPORT_PROBLEM_URL}>Open an issue on GitHub</ExternalLink>
        </SettingsRow>
        <SettingsRow label="Settings file">
          <code className="pane inline-block max-w-full px-2.5 py-1.5 font-mono text-[13px] break-all">{settingsPath()}</code>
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
    <Frame menu panel={<SettingsPanel current={meta.slug} />} title={meta.label}>
      <PageBody>
        <PageHeader title={meta.label} description={page.description} />
        {await page.content()}
      </PageBody>
    </Frame>
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 underline-offset-4 hover:underline">
      {children}
      <ArrowUpRight aria-hidden className="size-3.5 text-muted-foreground" />
    </a>
  );
}
