"use client";

import type { SpeechState, VoiceSettings as Voice } from "@kinemate/schema";
import { useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { type Choice, Segmented } from "@/components/segmented";
import { SelectMenu, type SelectOption } from "@/components/select-menu";
import { SettingsCard, SettingsRow } from "@/components/settings/settings-card";
import { Tag } from "@/components/tag";
import { Switch } from "@/components/ui/switch";
import { AGENT } from "@/lib/agent";
import { keysOf, useMac, VOICE_SHORTCUT } from "@/lib/shortcuts";
import { MicrophoneCard } from "./microphone-card";
import { CloudList, LocalList } from "./model-list";
import { useSpeech } from "./use-speech";
import { WordsCard } from "./words-card";

const MODES: readonly Choice<Voice["mode"]>[] = [
  { value: "auto", label: "Auto" },
  { value: "hold", label: "Hold" },
  { value: "toggle", label: "Toggle" },
];

const MODE_HELP: Record<Voice["mode"], string> = {
  auto: "Tap to start and tap again to stop, or hold and talk.",
  hold: "Talks while you hold the key or the button.",
  toggle: "Tap to start, tap again to stop.",
};

/** The languages you can pick. Each model understands some of them: one that doesn't finds the language itself. */
const LANGUAGES: readonly SelectOption<string>[] = [
  { value: "auto", label: "Auto-detect" },
  ...Object.entries({
    en: "English",
    de: "German",
    fr: "French",
    es: "Spanish",
    it: "Italian",
    pt: "Portuguese",
    nl: "Dutch",
    pl: "Polish",
    cs: "Czech",
    sv: "Swedish",
    da: "Danish",
    fi: "Finnish",
    ro: "Romanian",
    hu: "Hungarian",
    el: "Greek",
    ru: "Russian",
    uk: "Ukrainian",
    tr: "Turkish",
    ar: "Arabic",
    hi: "Hindi",
    zh: "Chinese",
    ja: "Japanese",
    ko: "Korean",
  }).map(([value, label]) => ({ value, label })),
];

type Where = "local" | "cloud";
const WHERE: readonly Choice<Where>[] = [
  { value: "local", label: "On this computer" },
  { value: "cloud", label: "Cloud" },
];

/** Settings › Voice: talking to Kinora instead of typing. */
export function VoiceSettings({ initial }: { initial: SpeechState }) {
  const speech = useSpeech(initial);
  const { state, change } = speech;
  const { voice } = state;
  const mac = useMac();
  const [where, setWhere] = useState<Where>(voice.model === "openai" || voice.model === "compatible" ? "cloud" : "local");
  const chosen = state.models.find((model) => model.id === voice.model);

  return (
    <div className="flex flex-col gap-stack">
      <ErrorNote>{speech.error}</ErrorNote>
      <SettingsCard title="Voice" description={`Say what you want ${AGENT} to do.`}>
        <SettingsRow label="Voice input" description={`Talk to ${AGENT} instead of typing.`} action={<Switch label="Voice input" checked={voice.on} onChange={(on) => change({ on })} />} />
        <SettingsRow label="Shortcut" description="Works while the chat's bar is on screen." action={<Tag className="font-mono">{keysOf(VOICE_SHORTCUT, mac)}</Tag>} />
        <SettingsRow label="Mode" description={MODE_HELP[voice.mode]} action={<Segmented label="Mode" size="sm" value={voice.mode} onChange={(mode) => change({ mode })} choices={MODES} />} />
      </SettingsCard>

      <SettingsCard
        title="Speech model"
        description="Writes down what you say. Models on this computer never send your voice anywhere. Each model has its own licence."
        actions={<Segmented label="Where the model runs" size="sm" value={where} onChange={setWhere} choices={WHERE} />}
      >
        {where === "local" ? <LocalList speech={speech} /> : <CloudList speech={speech} />}
        <SettingsRow
          label="Language"
          description={chosen?.englishOnly ? `${chosen.name} only understands English.` : "Auto-detect suits most speech. Pick a language if it guesses wrong."}
          action={<SelectMenu label="Language" value={voice.language} options={LANGUAGES} onChange={(language) => change({ language })} />}
        />
        <SettingsRow label="Models folder" description="Downloaded models are kept here, on this computer only.">
          <code className="pane inline-block max-w-full px-2.5 py-1.5 font-mono text-[13px] break-all">{state.folder}</code>
        </SettingsRow>
      </SettingsCard>

      <MicrophoneCard voice={voice} change={change} />
      <WordsCard voice={voice} change={change} />
    </div>
  );
}
