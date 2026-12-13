"use client";

import { SpeechState, type VoiceSettings } from "@kinemate/schema";
import { useEffect, useState } from "react";
import { useSavedSetting } from "@/hooks/use-saved-setting";
import { api } from "@/lib/api";

/** How often the page asks how far a download is. */
const DOWNLOAD_EVERY_MS = 500;

export type Speech = ReturnType<typeof useSpeech>;

/**
 * Settings › Voice's state, from what the page was sent with. A change shows at once and is saved;
 * saves go one after another, and a failed one puts the settings back and says why. While a model
 * downloads, the page asks for its progress twice a second.
 */
export function useSpeech(initial: SpeechState) {
  const [state, setState] = useState(initial);
  const setVoice = (update: (now: VoiceSettings) => VoiceSettings) => setState((now) => ({ ...now, voice: update(now.voice) }));
  const { change, error, setError } = useSavedSetting(state.voice, setVoice, (change) =>
    // The answer may be older than a change made since: the settings on the page stay as they are.
    api.post("speech", SpeechState, change).then((answer) => setState((now) => ({ ...answer, voice: now.voice }))),
  );
  const downloading = state.models.some((model) => model.download);

  const refresh = () => api.get("speech", SpeechState).then(setState);

  useEffect(() => {
    if (!downloading) return;
    const timer = setInterval(() => void refresh().catch(() => undefined), DOWNLOAD_EVERY_MS);
    return () => clearInterval(timer);
  }, [downloading]);

  /** Runs a helper call, then reads the state again. A failure is said on the page. */
  const act = async (work: () => Promise<unknown>) => {
    setError(undefined);
    try {
      await work();
    } catch (failure) {
      setError((failure as Error).message);
    }
    await refresh().catch(() => undefined);
  };

  return { state, error, change, act, setState, reload: () => void refresh().catch(() => undefined) };
}
