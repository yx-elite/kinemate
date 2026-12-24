import { t } from "@kinemate/words";
import { KinemateError, settingsPath, tryLoadSettings } from "@kinemate/workspace";
import type { ReactNode } from "react";
import { Frame } from "@/components/app-shell/frame";
import { settingsSections, type SettingsSlug } from "@/components/app-shell/nav";
import { NoPage } from "@/components/page/missing";
import { PageBody, PageHeader } from "@/components/page/page-header";
import { SettingsPanel } from "@/components/panels/settings-panel";
import { LanguageChoice } from "@/components/settings/language-choice";
import { SettingsCard, SettingsProblem, SettingsRow } from "@/components/settings/settings-card";
import { PanelPlacesPicker, TextSizeChoice } from "@/components/settings/panel-places";
import { SeeThroughSwitch } from "@/components/settings/see-through";
import { ThemePicker } from "@/components/settings/theme-picker";
import { ArrowUpRight } from "lucide-react";
import { GithubMark } from "@/components/icons/github-mark";
import { AGENT } from "@/lib/agent";
import { REPO_URL } from "@/lib/links";
import { REPORT_PROBLEM_URL, VERSION } from "@/server/about";
import { offeredLanguages } from "@/server/language";
import { AiProviderSection } from "../sections/ai-provider";
import { UsageSection } from "../sections/usage";
import { VoiceSection } from "../sections/voice";
import { ProfileSection } from "../sections/profile";
import { WorkspacesSection } from "../sections/workspaces";

type Section = { about: () => string; content: () => Promise<ReactNode> };

const SECTIONS: Partial<Record<SettingsSlug, Section>> = {
  profile: {
    about: () => "How teammates see you in the workspaces you share.",
    content: ProfileSection,
  },
  ai: {
    about: () => `Which AI runs ${AGENT}, whether it works, and what it costs.`,
    content: AiProviderSection,
  },
  voice: {
    about: () => `Talk to ${AGENT} instead of typing: the speech model, the microphone and your words.`,
    content: VoiceSection,
  },
  usage: {
    about: () => "Every AI run on this computer, by day and by provider, with what each cost. Teammates never see them.",
    content: UsageSection,
  },
  workspaces: {
    about: () => "Where new workspaces go, the workspaces you opened, and the copies on this computer.",
    content: WorkspacesSection,
  },
  appearance: {
    about: () => t("settings.appearance.about"),
    content: async () => {
      const settings = await tryLoadSettings();
      if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
      const languages = offeredLanguages();
      return (
        <SettingsCard title={t("settings.appearance.display.title")} description={t("settings.appearance.display.about")}>
          <SettingsRow label={t("settings.appearance.theme.name")} description={t("settings.appearance.theme.about")}>
            <ThemePicker saved={settings.theme} />
          </SettingsRow>
          <SettingsRow label={t("settings.appearance.seeThrough.name")} description={t("settings.appearance.seeThrough.about")} action={<SeeThroughSwitch />} />
          <SettingsRow label={t("settings.appearance.panels.name")} description={t("settings.appearance.panels.about")}>
            <PanelPlacesPicker />
          </SettingsRow>
          <SettingsRow label={t("settings.appearance.textSize.name")} description={t("settings.appearance.textSize.about")} action={<TextSizeChoice />} />
          {languages.length > 1 && <SettingsRow label={t("settings.appearance.language.name")} description={t("settings.appearance.language.about")} action={<LanguageChoice saved={settings.language} offered={languages} />} />}
        </SettingsCard>
      );
    },
  },
  about: {
    about: () => "This copy of Kinemate.",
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
  const meta = settingsSections().find((s) => s.slug === section);
  const page = SECTIONS[section as SettingsSlug];
  if (!meta || !page) return <NoPage />;
  return (
    <Frame menu panel={<SettingsPanel current={meta.slug} />} title={meta.label}>
      <PageBody>
        <PageHeader title={meta.label} description={page.about()} />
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
