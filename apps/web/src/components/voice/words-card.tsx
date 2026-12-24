"use client";

import type { VoiceChange, VoiceSettings } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { SettingsCard, SettingsRow } from "@/components/settings/settings-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

/** The most words you can list. */
const MOST_WORDS = 200;

/** Settings › Voice › Words: what is left out, and the words the speech model should know. */
export function WordsCard({ voice, change }: { voice: VoiceSettings; change: (change: VoiceChange) => void }) {
  const [word, setWord] = useState("");
  const [heard, setHeard] = useState("");
  const add = () => {
    const entry = { word: word.trim(), ...(heard.trim() && { heard: heard.trim() }) };
    if (!entry.word) return;
    // A word listed again takes the place of the one before.
    change({ vocabulary: [...voice.vocabulary.filter((kept) => kept.word.toLowerCase() !== entry.word.toLowerCase()), entry].slice(-MOST_WORDS) });
    setWord("");
    setHeard("");
  };

  return (
    <SettingsCard title={t("voice.words.title")} description={t("voice.words.about")}>
      <SettingsRow label={t("voice.words.fillers.name")} description={t("voice.words.fillers.about")} action={<Switch label={t("voice.words.fillers.name")} checked={voice.removeFillers} onChange={(removeFillers) => change({ removeFillers })} />} />
      <SettingsRow label={t("voice.words.vocabulary.name")} description={t("voice.words.vocabulary.about")}>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <Input aria-label={t("voice.words.vocabulary.word")} value={word} onChange={(event) => setWord(event.target.value)} placeholder={t("voice.words.vocabulary.word")} maxLength={60} className="w-44 flex-1" />
          <Input aria-label={t("voice.words.vocabulary.heard")} value={heard} onChange={(event) => setHeard(event.target.value)} placeholder={t("voice.words.vocabulary.heard")} maxLength={60} className="w-44 flex-1" />
          <Button type="submit" variant="raised" disabled={!word.trim()}>
            <Plus />
            {t("voice.words.vocabulary.add")}
          </Button>
        </form>
        {voice.vocabulary.length > 0 && (
          <ul aria-label={t("voice.words.vocabulary.yours")} className="mt-3 flex flex-wrap gap-1.5">
            {voice.vocabulary.map((entry) => (
              <li key={entry.word} className="pane flex h-7 items-center gap-1.5 pr-0.5 pl-2.5 text-[13px]">
                <span>{entry.word}</span>
                {entry.heard && <span className="text-muted-foreground">{t("voice.words.vocabulary.heardAs", { words: entry.heard })}</span>}
                <Button
                  variant="quiet"
                  size="icon-sm"
                  aria-label={t("voice.words.vocabulary.remove", { word: entry.word })}
                  className="size-6"
                  onClick={() => change({ vocabulary: voice.vocabulary.filter((kept) => kept !== entry) })}
                >
                  <X className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </SettingsRow>
      <SettingsRow label={t("voice.words.namesHint.name")} description={t("voice.words.namesHint.about")} action={<Switch label={t("voice.words.namesHint.name")} checked={voice.namesAsHint} onChange={(namesAsHint) => change({ namesAsHint })} />} />
    </SettingsCard>
  );
}
