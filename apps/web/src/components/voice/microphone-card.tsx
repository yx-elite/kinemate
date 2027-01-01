"use client";

import type { VoiceChange, VoiceSettings } from "@kinemate/schema";
import { t } from "@kinemate/words";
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

const silences = (): SelectOption<string>[] => [
  { value: "off", label: t("voice.microphone.silence.off") },
  ...[5, 10, 30].map((seconds) => ({ value: String(seconds), label: t("when.seconds", { seconds }) })),
  ...[1, 2].map((minutes) => ({ value: String(minutes * 60), label: t("when.minutes", { minutes }) })),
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
      setTimeout(() => {
        capture.current?.stop();
        capture.current = null;
        setLevel(null);
      }, TEST_MS);
      // The names show now. The test goes on without them, and always stops.
      void listMicrophones().then(setMicrophones, () => undefined);
    } catch (failure) {
      setProblem(microphoneProblem(failure));
    } finally {
      setOpening(false);
    }
  };

  const options = [{ value: SYSTEM, label: t("voice.microphone.input.system") }, ...microphones];
  const chosen = voice.microphone && microphones.some((microphone) => microphone.value === voice.microphone) ? voice.microphone : SYSTEM;
  return (
    <SettingsCard title={t("voice.microphone.title")} description={t("voice.microphone.about")}>
      <SettingsRow
        label={t("voice.microphone.input.name")}
        description={microphones.length ? undefined : t("voice.microphone.input.unknown")}
        action={<SelectMenu label={t("voice.microphone.input.choice")} value={chosen} options={options} onChange={(value) => change({ microphone: value === SYSTEM ? null : value })} />}
      />
      <SettingsRow
        label={t("voice.microphone.test.name")}
        description={t(level === null ? "voice.microphone.test.about" : "voice.microphone.test.listening")}
        action={
          <Button variant="raised" size="sm" disabled={level !== null || opening} onClick={() => void test()}>
            {t("voice.microphone.test.button")}
          </Button>
        }
      >
        {level !== null ? (
          <div className="pt-1">
            <ProgressBar label={t("voice.microphone.test.level")} value={level} />
          </div>
        ) : (
          problem && <ErrorNote>{problem}</ErrorNote>
        )}
      </SettingsRow>
      <SettingsRow
        label={t("voice.microphone.silence.name")}
        description={t("voice.microphone.silence.about")}
        action={<SelectMenu label={t("voice.microphone.silence.name")} value={voice.stopAfterSilence === null ? "off" : String(voice.stopAfterSilence)} options={silences()} onChange={(value) => change({ stopAfterSilence: value === "off" ? null : Number(value) })} />}
      />
    </SettingsCard>
  );
}
