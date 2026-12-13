"use client";

import type { VoiceChange, VoiceSettings } from "@kinemate/schema";
import { useEffect, useRef, useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { ProgressBar } from "@/components/progress-bar";
import { SelectMenu, type SelectOption } from "@/components/select-menu";
import { SettingsCard, SettingsRow } from "@/components/settings/settings-card";
import { Button } from "@/components/ui/button";
import { type Capture, levelOf, listMicrophones, microphoneProblem, startCapture } from "@/lib/microphone";

/** How long Test listens. */
const TEST_MS = 5_000;
/** The "system default" choice: the browser has no id for it, so it is saved as null. */
const SYSTEM = "system";

const SILENCE: readonly SelectOption<string>[] = [
  { value: "off", label: "Off" },
  { value: "5", label: "5 s" },
  { value: "10", label: "10 s" },
  { value: "30", label: "30 s" },
  { value: "60", label: "1 min" },
  { value: "120", label: "2 min" },
];

/** Settings › Voice › Microphone: which microphone records, a test of it, and when a quiet recording stops. */
export function MicrophoneCard({ voice, change }: { voice: VoiceSettings; change: (change: VoiceChange) => void }) {
  const [microphones, setMicrophones] = useState<SelectOption<string>[]>([]);
  const [level, setLevel] = useState<number | null>(null);
  const [problem, setProblem] = useState<string>();
  /** The microphone is opening: Test waits, so a second press never opens a second one. */
  const [opening, setOpening] = useState(false);
  const capture = useRef<Capture | null>(null);
  /** The card is on screen. One that went away while the microphone opened stops it at once. */
  const alive = useRef(false);

  // The names show once the page may use the microphone; before that the list may be empty.
  useEffect(() => {
    alive.current = true;
    listMicrophones().then(setMicrophones, () => undefined);
    return () => {
      alive.current = false;
      capture.current?.stop();
      capture.current = null;
    };
  }, []);

  const test = async () => {
    setProblem(undefined);
    setOpening(true);
    try {
      const opened = await startCapture(voice.microphone, (chunk) => setLevel(levelOf(chunk)));
      if (!alive.current) return opened.stop();
      capture.current = opened;
      setLevel(0);
      setMicrophones(await listMicrophones());
      setTimeout(() => {
        capture.current?.stop();
        capture.current = null;
        setLevel(null);
      }, TEST_MS);
    } catch (failure) {
      setProblem(microphoneProblem(failure));
    } finally {
      setOpening(false);
    }
  };

  const options = [{ value: SYSTEM, label: "System default" }, ...microphones];
  const chosen = voice.microphone && microphones.some((microphone) => microphone.value === voice.microphone) ? voice.microphone : SYSTEM;
  return (
    <SettingsCard title="Microphone" description="What records your voice. Echo and background noise are taken out.">
      <SettingsRow
        label="Input"
        description={microphones.length ? undefined : "Press Test to let Kinemate see your microphones."}
        action={<SelectMenu label="Microphone" value={chosen} options={options} onChange={(value) => change({ microphone: value === SYSTEM ? null : value })} />}
      />
      <SettingsRow
        label="Test"
        description={level === null ? "Speak for a few seconds and watch the bar move." : "Listening… say something."}
        action={
          <Button variant="raised" size="sm" disabled={level !== null || opening} onClick={() => void test()}>
            Test
          </Button>
        }
      >
        {level !== null ? (
          <div className="pt-1">
            <ProgressBar label="Microphone level" value={level} />
          </div>
        ) : (
          problem && <ErrorNote>{problem}</ErrorNote>
        )}
      </SettingsRow>
      <SettingsRow
        label="Stop after silence"
        description="A recording ends by itself after this much quiet."
        action={<SelectMenu label="Stop after silence" value={voice.stopAfterSilence === null ? "off" : String(voice.stopAfterSilence)} options={SILENCE} onChange={(value) => change({ stopAfterSilence: value === "off" ? null : Number(value) })} />}
      />
    </SettingsCard>
  );
}
