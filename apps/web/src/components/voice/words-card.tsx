"use client";

import type { VoiceChange, VoiceSettings } from "@kinemate/schema";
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
    <SettingsCard title="Words" description="Make what you say read well in the chat.">
      <SettingsRow label="Remove filler words" description="Leaves out um, uh and erm." action={<Switch label="Remove filler words" checked={voice.removeFillers} onChange={(removeFillers) => change({ removeFillers })} />} />
      <SettingsRow label="Vocabulary" description="Names and words the model should know, such as part names. If it writes one wrong, add what it writes, and it is changed each time.">
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            add();
          }}
        >
          <Input aria-label="Word" value={word} onChange={(event) => setWord(event.target.value)} placeholder="Word" maxLength={60} className="w-44 flex-1" />
          <Input aria-label="Heard as (optional)" value={heard} onChange={(event) => setHeard(event.target.value)} placeholder="Heard as (optional)" maxLength={60} className="w-44 flex-1" />
          <Button type="submit" variant="raised" disabled={!word.trim()}>
            <Plus />
            Add
          </Button>
        </form>
        {voice.vocabulary.length > 0 && (
          <ul aria-label="Your words" className="mt-3 flex flex-wrap gap-1.5">
            {voice.vocabulary.map((entry) => (
              <li key={entry.word} className="pane flex h-7 items-center gap-1.5 pr-0.5 pl-2.5 text-[13px]">
                <span>{entry.word}</span>
                {entry.heard && <span className="text-muted-foreground">heard as “{entry.heard}”</span>}
                <Button
                  variant="quiet"
                  size="icon-sm"
                  aria-label={`Remove ${entry.word}`}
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
      <SettingsRow label="Use workspace and module names as a hint" description="Helps the model spell the names of what you work on." action={<Switch label="Use workspace and module names as a hint" checked={voice.namesAsHint} onChange={(namesAsHint) => change({ namesAsHint })} />} />
    </SettingsCard>
  );
}
