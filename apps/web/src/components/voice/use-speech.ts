"use client";

import { SpeechState, type VoiceChange, type VoiceSettings } from "@kinemate/schema";
import { useEffect, useRef, useState } from "react";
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
  const { change: save, error, setError } = useSavedSetting(state.voice, setVoice, (change) =>
    // The answer may be older than a change made since: the settings on the page stay as they are.
    api.post("speech", SpeechState, change).then((answer) => setState((now) => ({ ...answer, voice: now.voice }))),
  );
  const downloading = state.models.some((model) => model.download);

  /** The changes made so far, and the save of the last one. Saves go one after another, so once it ended, all did. */
  const changes = useRef<{ made: number; saved: Promise<unknown> }>({ made: 0, saved: Promise.resolve() });
  const change = (next: VoiceChange) => {
    changes.current = { made: changes.current.made + 1, saved: save(next) };
  };

  /** Reads the state again. An answer may not know a change made since it was asked for, so then it asks anew. */
  const refresh = async () => {
    for (;;) {
      const { made, saved } = changes.current;
      await saved;
      const answer = await api.get("speech", SpeechState);
      if (made === changes.current.made) return setState(answer);
    }
  };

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
