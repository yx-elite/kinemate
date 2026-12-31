import { t } from "@kinemate/words";
import { KinemateError, settingsFileInUse, settingsPath, tryLoadSettings } from "@kinemate/workspace";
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
import { REPO_URL } from "@/lib/links";
import { REPORT_PROBLEM_URL, VERSION, WHATS_NEW_URL } from "@/server/about";
import { offeredLanguages } from "@/server/language";
import { AiProviderSection } from "../sections/ai-provider";
import { UsageSection } from "../sections/usage";
import { VoiceSection } from "../sections/voice";
import { ProfileSection } from "../sections/profile";
import { WorkspacesSection } from "../sections/workspaces";

type Section = { about: () => string; content: () => Promise<ReactNode> };

const SECTIONS: Partial<Record<SettingsSlug, Section>> = {
  profile: {
    about: () => t("settings.profile.about"),
    content: ProfileSection,
  },
  ai: {
    about: () => t("settings.ai.about"),
    content: AiProviderSection,
  },
  voice: {
    about: () => t("settings.voice.about"),
    content: VoiceSection,
  },
  usage: {
    about: () => t("settings.usage.about"),
    content: UsageSection,
  },
  workspaces: {
    about: () => t("settings.workspaces.about"),
    content: WorkspacesSection,
  },
  appearance: {
    about: () => t("settings.appearance.about"),
    content: async () => {
      const settings = await tryLoadSettings();
      if (settings instanceof KinemateError) return <SettingsProblem message={settings.message} />;
      const languages = offeredLanguages();
      return (
        <SettingsCard title={t("settings.appearance.display.title")}>
          <SettingsRow label={t("settings.appearance.theme.name")} action={<ThemePicker />} wide />
          <SettingsRow label={t("settings.appearance.panels.name")} description={t("settings.appearance.panels.about")} action={<PanelPlacesPicker />} wide />
          <SettingsRow label={t("settings.appearance.textSize.name")} description={t("settings.appearance.textSize.about")} action={<TextSizeChoice />} />
          <SettingsRow label={t("settings.appearance.seeThrough.name")} description={t("settings.appearance.seeThrough.about")} action={<SeeThroughSwitch />} />
          {languages.length > 1 && <SettingsRow label={t("settings.appearance.language.name")} description={t("settings.appearance.language.about")} action={<LanguageChoice saved={settings.language} offered={languages} />} />}
        </SettingsCard>
      );
    },
  },
  about: {
    about: () => t("settings.about.about"),
    content: async () => (
      <SettingsCard title={t("settings.about.app.title")}>
        <SettingsRow label={t("settings.about.version")}>
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {VERSION}
            <ExternalLink href={WHATS_NEW_URL}>{t("common.whatsNew")}</ExternalLink>
          </span>
        </SettingsRow>
        <SettingsRow label={t("settings.about.licence")}>Apache 2.0</SettingsRow>
        <SettingsRow label={t("settings.about.source")}>
          <ExternalLink href={REPO_URL}>
            <GithubMark />
            yx-elite/kinemate
          </ExternalLink>
        </SettingsRow>
        <SettingsRow label={t("settings.about.report")}>
          <ExternalLink href={REPORT_PROBLEM_URL}>{t("settings.about.openIssue")}</ExternalLink>
        </SettingsRow>
        <SettingsRow label={t("settings.about.file")}>
          <code className="pane inline-block max-w-full px-2.5 py-1.5 font-mono text-[13px] break-all">{await settingsFileInUse().catch(settingsPath)}</code>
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
