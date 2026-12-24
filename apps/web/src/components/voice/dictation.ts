import { LiveStart, LiveText, Transcript } from "@kinemate/schema";
import { api } from "@/lib/api";
import { joinChunks } from "@/lib/microphone";

/**
 * Sound goes to the helper once this much has come, 0.3 s: often enough that the words keep up
 * with you, seldom enough that the helper isn't asked more than it can answer.
 */
const SEND_SAMPLES = 4_800;

/** What became of a recording: the words that could be written down, and what went wrong, if anything did. */
type Heard = { text: string; failure?: Error };

/** A recording the helper writes down while you speak. */
export type Dictation = {
  /** The microphone's next piece of sound. */
  hear: (samples: Float32Array) => void;
  /** You are done, or something failed: the rest of the sound goes, and all the words come back. When that fails too, those you saw so far. */
  end: () => Promise<Heard>;
  /** All of the sound, to send it again without speaking again. */
  sound: () => readonly Float32Array[];
  /** Throws the recording away. */
  cancel: () => void;
};

/**
 * Starts a dictation at the helper. The sound goes in pieces, one request at a time: while one is
 * on its way, the next pieces wait and then go together, so a slow model never falls behind by
 * more than one answer. `onText` hears the words so far after each answer; `onFail` hears the first
 * problem, such as no speech model. `recorded` is the sound of a recording that is sent again.
 */
export function startDictation(names: readonly string[], { onText, onFail }: { onText: (text: LiveText) => void; onFail: (failure: Error) => void }, recorded: readonly Float32Array[] = []): Dictation {
  const id = api.post("speech/live", LiveStart, { names }).then((started) => started.id);
  const sound = [...recorded];
  const waiting = [...recorded];
  let waitingSamples = 0;
  let shown: LiveText = { committed: "", tentative: "" };
  let line: Promise<void> = Promise.resolve();
  let sending = false;
  let failure: Error | undefined;
  let over = false;

  const sendWaiting = async () => {
    const at = await id;
    const samples = joinChunks(waiting.splice(0));
    waitingSamples = 0;
    shown = await api.postBytes(`speech/live/${at}`, LiveText, samples);
    if (!over) onText(shown);
  };
  const send = () => {
    if (sending || failure || over) return line;
    sending = true;
    line = (async () => {
      try {
        while (waiting.length && !over) await sendWaiting();
      } catch (error) {
        failure = error as Error;
        if (!over) onFail(failure);
      } finally {
        sending = false;
      }
    })();
    return line;
  };

  return {
    hear: (samples) => {
      sound.push(samples);
      waiting.push(samples);
      waitingSamples += samples.length;
      if (waitingSamples >= SEND_SAMPLES) void send();
    },
    end: async () => {
      await line;
      await send();
      try {
        const { text } = await api.post(`speech/live/${await id}/end`, Transcript, {});
        return { text: text.trim(), failure };
      } catch (error) {
        return { text: `${shown.committed} ${shown.tentative}`.trim(), failure: error as Error };
      }
    },
    sound: () => sound,
    cancel: () => {
      over = true;
      id.then((at) => api.delete(`speech/live/${at}`)).catch(() => undefined);
    },
  };
}
