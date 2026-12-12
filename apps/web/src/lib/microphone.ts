/** Every speech model takes 16,000 samples a second, one channel. */
const RATE = 16_000;

/** A recording going on: `stop` lets go of the microphone. */
export type Capture = { stop: () => void };

/** Why the microphone can't be used, in words that say what to do. */
export function microphoneProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "The browser blocks the microphone. Allow it for this page: click the icon left of the address, turn the microphone on, then try again.";
  if (name === "NotFoundError") return "No microphone was found. Plug one in, or pick another in Settings › Voice.";
  if (name === "NotReadableError") return "Another app is using the microphone. Close it, then try again.";
  return "Kinemate couldn't start the microphone. Try again.";
}

/**
 * Opens the microphone with echo and noise taken out, as for a call. A microphone that is gone,
 * such as one unplugged since you picked it, falls back to the system's default.
 */
async function openMicrophone(deviceId: string | null): Promise<MediaStream> {
  const audio: MediaTrackConstraints = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  if (!deviceId) return navigator.mediaDevices.getUserMedia({ audio });
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: { exact: deviceId } } });
  } catch (error) {
    if (error instanceof DOMException && (error.name === "OverconstrainedError" || error.name === "NotFoundError")) return navigator.mediaDevices.getUserMedia({ audio });
    throw error;
  }
}

/** Sound at the browser's own rate when it refuses to record at 16,000 a second: the sound thread then makes it 16,000. */
function soundContext(): AudioContext {
  try {
    return new AudioContext({ sampleRate: RATE });
  } catch {
    return new AudioContext();
  }
}

/**
 * Records from the microphone and hands each tenth of a second to `onChunk`, as 16,000 samples a
 * second. Throws when the microphone can't be used: `microphoneProblem` says why.
 */
export async function startCapture(deviceId: string | null, onChunk: (samples: Float32Array) => void): Promise<Capture> {
  const stream = await openMicrophone(deviceId);
  const context = soundContext();
  try {
    await context.audioWorklet.addModule("/voice-capture.js");
    const source = context.createMediaStreamSource(stream);
    const capture = new AudioWorkletNode(context, "voice-capture", { processorOptions: { rate: RATE } });
    capture.port.onmessage = (event: MessageEvent<Float32Array>) => onChunk(event.data);
    source.connect(capture);
    // Some browsers only run a sound thread whose sound goes somewhere. It puts out nothing, so nothing is heard.
    capture.connect(context.destination);
    await context.resume();
  } catch (error) {
    stream.getTracks().forEach((track) => track.stop());
    void context.close();
    throw error;
  }
  return {
    stop: () => {
      stream.getTracks().forEach((track) => track.stop());
      void context.close();
    },
  };
}

/** The softest and loudest sound the level shows, in decibels: a quiet room and speaking up close. */
const SOFTEST_DB = -55;
const LOUDEST_DB = -15;

/**
 * How loud a chunk is, from 0 (a quiet room) to 1 (speaking up close). Ears hear loudness in
 * steps of ten times more sound, so the level follows decibels: soft speech then moves the wave as
 * much as loud speech does.
 */
export function levelOf(samples: Float32Array): number {
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  const decibels = 10 * Math.log10(sum / Math.max(1, samples.length) + 1e-12);
  return Math.min(1, Math.max(0, (decibels - SOFTEST_DB) / (LOUDEST_DB - SOFTEST_DB)));
}

/** Below this level, about -40 dB, a chunk counts as quiet, for "Stop after silence". */
export const QUIET = 0.375;

/** The microphones on this computer. Their names show only once the page may use the microphone. */
export async function listMicrophones(): Promise<{ value: string; label: string }[]> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((device) => device.kind === "audioinput" && device.deviceId && device.deviceId !== "default" && device.deviceId !== "communications")
    .map((device, index) => ({ value: device.deviceId, label: device.label || `Microphone ${index + 1}` }));
}

/** Glues the chunks of a recording into one, to send to the helper. */
export function joinChunks(chunks: readonly Float32Array[]): Float32Array<ArrayBuffer> {
  const all = new Float32Array(chunks.reduce((length, chunk) => length + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}
