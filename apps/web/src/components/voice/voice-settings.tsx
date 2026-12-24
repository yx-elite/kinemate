"use client";

import type { SpeechState, VoiceSettings as Voice } from "@kinemate/schema";
import { locale, t } from "@kinemate/words";
import { useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { type Choice, Segmented } from "@/components/segmented";
import { SelectMenu, type SelectOption } from "@/components/select-menu";
import { SettingsCard, SettingsRow } from "@/components/settings/settings-card";
import { Switch } from "@/components/ui/switch";
import { Keys } from "@/components/keys";
import { MicrophoneCard } from "./microphone-card";
import { CloudList, LocalList } from "./model-list";
import { useSpeech } from "./use-speech";
import { WordsCard } from "./words-card";

const modes = (): Choice<Voice["mode"]>[] => [
  { value: "auto", label: t("voice.mode.auto") },
  { value: "hold", label: t("voice.mode.hold") },
  { value: "toggle", label: t("voice.mode.toggle") },
];

/** The languages you can pick. Each model understands some of them: one that doesn't finds the language itself. */
const LANGUAGES = ["en", "de", "fr", "es", "it", "pt", "nl", "pl", "cs", "sv", "da", "fi", "ro", "hu", "el", "ru", "uk", "tr", "ar", "hi", "zh", "ja", "ko"];

function languages(): SelectOption<string>[] {
  const names = new Intl.DisplayNames(locale(), { type: "language" });
  return [{ value: "auto", label: t("voice.language.auto") }, ...LANGUAGES.map((value) => ({ value, label: names.of(value) ?? value }))];
}

type Where = "local" | "cloud";
const places = (): Choice<Where>[] => [
  { value: "local", label: t("voice.model.where.here") },
  { value: "cloud", label: t("voice.model.where.cloud") },
];

/** Settings › Voice: talking to Kinora instead of typing. */
export function VoiceSettings({ initial }: { initial: SpeechState }) {
  const speech = useSpeech(initial);
  const { state, change } = speech;
  const { voice } = state;
  const [where, setWhere] = useState<Where>(voice.model === "openai" || voice.model === "compatible" ? "cloud" : "local");
  const chosen = state.models.find((model) => model.id === voice.model);

  return (
    <div className="flex flex-col gap-stack">
      <ErrorNote>{speech.error}</ErrorNote>
      <SettingsCard title={t("voice.talk.title")} description={t("voice.talk.about")}>
        <SettingsRow label={t("voice.talk.on.name")} description={t("voice.talk.on.about")} action={<Switch label={t("voice.talk.on.name")} checked={voice.on} onChange={(on) => change({ on })} />} />
        <SettingsRow label={t("voice.talk.shortcut.name")} description={t("voice.talk.shortcut.about")} action={<Keys id="talk" />} />
        <SettingsRow label={t("voice.mode.name")} description={t(`voice.mode.about.${voice.mode}`)} action={<Segmented label={t("voice.mode.name")} size="sm" value={voice.mode} onChange={(mode) => change({ mode })} choices={modes()} />} />
      </SettingsCard>

      <SettingsCard
        title={t("voice.model.title")}
        description={t("voice.model.about")}
        actions={<Segmented label={t("voice.model.where.name")} size="sm" value={where} onChange={setWhere} choices={places()} />}
      >
        {where === "local" ? <LocalList speech={speech} /> : <CloudList speech={speech} />}
        <SettingsRow
          label={t("voice.language.name")}
          description={chosen?.englishOnly ? t("voice.language.englishOnly", { model: chosen.name }) : t("voice.language.about")}
          action={<SelectMenu label={t("voice.language.name")} value={voice.language} options={languages()} onChange={(language) => change({ language })} />}
        />
      </SettingsCard>

      <MicrophoneCard voice={voice} change={change} />
      <WordsCard voice={voice} change={change} />
    </div>
  );
}
