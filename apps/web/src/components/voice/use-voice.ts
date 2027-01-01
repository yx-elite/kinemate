"use client";

import type { LiveText } from "@kinemate/schema";
import { SpeechState } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { type PointerEvent, type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
import { z } from "zod";
import { api } from "@/lib/api";
import { type Capture, levelOf, microphoneProblem, QUIET, startCapture } from "@/lib/microphone";
import { pressed as keysPressed, SHORTCUTS } from "@/lib/shortcuts";

import { type Dictation, startDictation } from "./dictation";

/** The letter of the shortcut that talks: letting go of it ends a hold. */
const TALK_KEY = SHORTCUTS.talk.keys.slice(-1);

/** A press longer than this is a hold, and letting go ends the recording. A shorter one is a tap, which leaves it going. */
const HOLD_MS = 400;

const NOTHING_YET: LiveText = { committed: "", tentative: "" };

/** The boxes on screen that may hear the shortcut. Only the newest one does, such as a message you edit over the chat's box. */
const bars: object[] = [];
/** The box that records now, and what ends it with its words kept: two never record at once. One object, changed in place, as the React Compiler drops a hook's writes to a module `let`. */
const recorder: { now: { bar: object; end: () => void } | null } = { now: null };
/** `bar` records no more. */
const rests = (bar: object) => {
  if (recorder.now?.bar === bar) recorder.now = null;
};

export type Voice = {
  /** Voice input is on in Settings › Voice: the bar shows its microphone. */
  on: boolean;
  /** When the recording started, while it goes on. */
  recording: number | null;
  /** The helper writes down the last of what you said. */
  writing: boolean;
  /** The words written down so far while you speak, until they go into the box. */
  live: LiveText | null;
  /** How loud the newest tenth of a second was, from 0 to 1, for the wave. */
  level: RefObject<number>;
  error?: string;
  /** Sends the recording again, when nothing of it could be written down. */
  tryAgain?: () => void;
  /** The note that says to pick a speech model first. */
  note: boolean;
  closeNote: () => void;
  /** The microphone button went down: a tap starts, a hold talks while held, as Settings › Voice says. */
  onPointerDown: (event: PointerEvent) => void;
  /** The microphone button was pressed with the keyboard. */
  onClick: (event: { detail: number }) => void;
  cancel: () => void;
  done: () => void;
};

/**
 * The chat's microphone: records with the microphone and the speech model chosen in Settings ›
 * Voice, and has the helper write it down while you speak. The words so far are in `live`; once
 * you are done they go to `onHeard`. ⌘E (Ctrl+E on Windows)
 * starts and stops it while the box is on screen: the newest one, or the one that records. `names`, the workspace's and module's, help the
 * model spell them.
 */
export function useVoice({ names, onHeard }: { names: readonly string[]; onHeard: (text: string) => void }): Voice {
  const [speech, setSpeech] = useState<SpeechState>();
  const [recording, setRecording] = useState<number | null>(null);
  const [writing, setWriting] = useState(false);
  const [live, setLive] = useState<LiveText | null>(null);
  const [error, setError] = useState<string>();
  /** The sound of the last recording, when nothing of it could be written down. */
  const [unwritten, setUnwritten] = useState<readonly Float32Array[]>();
  const [note, setNote] = useState(false);
  const capture = useRef<Capture | null>(null);
  const dictation = useRef<Dictation | null>(null);
  const level = useRef(0);
  const lastLoud = useRef(0);
  /** When the key or button went down, until it goes up. */
  const pressed = useRef<number | null>(null);
  /** The microphone is starting. A hold let go meanwhile stops it once it started. */
  const starting = useRef<{ stop: boolean } | null>(null);
  const heard = useRef(onHeard);
  const me = useRef({});
  /** The bar is on screen. One that went away while the microphone opened stops it at once. */
  const alive = useRef(false);
  const voice = speech?.voice;

  useEffect(() => {
    heard.current = onHeard;
  });

  useEffect(() => {
    const asked = new AbortController();
    api.get("speech", SpeechState, asked.signal).then((state) => {
      setSpeech(state);
      if (state.ready && state.voice.on) void api.post("speech/warm", z.unknown(), {}).catch(() => undefined);
    }, () => undefined);
    const bar = me.current;
    bars.push(bar);
    alive.current = true;
    return () => {
      alive.current = false;
      asked.abort();
      bars.splice(bars.indexOf(bar), 1);
      rests(bar);
      capture.current?.stop();
      capture.current = null;
      dictation.current?.cancel();
    };
  }, []);

  /** Ends `said`, and puts its words in the box, also when something went wrong on the way. */
  const writeDown = async (said: Dictation) => {
    setWriting(true);
    const { text, failure } = await said.end();
    if (text) heard.current(text);
    else if (failure) setUnwritten(said.sound());
    if (failure) setError(failure.message);
    else if (!text) setError(t("voice.microphone.nothingHeard"));
    setLive(null);
    setWriting(false);
  };

  const finish = async (use: boolean) => {
    const going = capture.current;
    const said = dictation.current;
    if (!going || !said) return;
    capture.current = null;
    dictation.current = null;
    going.stop();
    rests(me.current);
    setRecording(null);
    if (use) return writeDown(said);
    said.cancel();
    setLive(null);
  };

  const tryAgain = () => {
    if (writing) return;
    setError(undefined);
    setUnwritten(undefined);
    setLive(NOTHING_YET);
    void writeDown(startDictation(names, { onText: setLive, onFail: () => undefined }, unwritten));
  };

  const start = async () => {
    if (capture.current || starting.current || writing || !voice) return;
    setError(undefined);
    setUnwritten(undefined);
    if (!speech.ready) return setNote(true);
    recorder.now?.end();
    const begun = { stop: false };
    starting.current = begun;
    recorder.now = { bar: me.current, end: () => (starting.current ? void (starting.current.stop = true) : void finish(true)) };
    lastLoud.current = Date.now();
    // The helper starts loading the speech model while the microphone opens.
    const said = startDictation(names, {
      onText: setLive,
      onFail: (failure) => {
        setError(failure.message);
        void finish(true);
      },
    });
    try {
      const opened = await startCapture(voice.microphone, (chunk) => {
        said.hear(chunk);
        level.current = levelOf(chunk);
        if (level.current > QUIET) lastLoud.current = Date.now();
        else if (voice.stopAfterSilence !== null && Date.now() - lastLoud.current > voice.stopAfterSilence * 1000) void finish(true);
      });
      // The bar went away while the microphone opened, such as while the browser asked to allow it.
      if (!alive.current) {
        opened.stop();
        said.cancel();
        return;
      }
      capture.current = opened;
      dictation.current = said;
      setLive(NOTHING_YET);
      setRecording(Date.now());
      if (begun.stop) void finish(true);
    } catch (failure) {
      said.cancel();
      rests(me.current);
      setError(microphoneProblem(failure));
    } finally {
      starting.current = null;
    }
  };

  const press = () => {
    if (capture.current) {
      if (voice?.mode !== "hold") void finish(true);
      return;
    }
    pressed.current = Date.now();
    void start();
  };

  const release = () => {
    const at = pressed.current;
    pressed.current = null;
    if (at === null || !voice) return;
    if (voice.mode === "toggle" || (voice.mode === "auto" && Date.now() - at < HOLD_MS)) return;
    if (starting.current) starting.current.stop = true;
    else void finish(true);
  };

  // On a Mac the E key's "up" never comes while ⌘ is down, so letting go of ⌘ also ends a hold.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if ((recorder.now?.bar ?? bars.at(-1)) !== me.current || !voice?.on) return;
    const key = event.key.toLowerCase();
    if (event.type === "keyup") {
      if (key === TALK_KEY || key === "meta" || key === "control") release();
      return;
    }
    if (!keysPressed(event, SHORTCUTS.talk.keys)) return;
    event.preventDefault();
    if (!event.repeat) press();
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, []);

  return {
    on: voice?.on ?? true,
    recording,
    writing,
    live,
    level,
    error,
    tryAgain: unwritten && tryAgain,
    note,
    closeNote: () => setNote(false),
    onPointerDown: (event) => {
      if (event.button !== 0) return;
      press();
      window.addEventListener("pointerup", release, { once: true });
    },
    // A click with the mouse already pressed; only the keyboard's Enter and Space come here with no clicks counted.
    onClick: (event) => event.detail === 0 && press(),
    cancel: () => void finish(false),
    done: () => void finish(true),
  };
}
