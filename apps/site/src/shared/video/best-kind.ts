// Which file of a clip to play: the smallest kind that this computer plays with its video chip, so nothing drops a picture.

type Size = { width: number; height: number; /** Bits in a second. */ bitrate: number; /** Pictures in a second. */ framerate: number };
/** Whether this computer plays a file like this one with its video chip. */
export async function playsWell(contentType: string, size: Size) {
  const found = await navigator.mediaCapabilities?.decodingInfo({ type: "file", video: { contentType, ...size } }).catch(() => undefined);
  return !!(found?.supported && found.smooth && found.powerEfficient);
}

/** From the smallest to the one that plays everywhere. */
const SMALLER = [
  ["av1", 'video/mp4; codecs="av01.0.13M.08"'],
  ["hevc", 'video/mp4; codecs="hvc1.1.6.L156.B0"'],
] as const;
type Kind = (typeof SMALLER)[number][0] | "h264";
const known = new Map<number, Promise<Kind>>();
async function look(width: number): Promise<Kind> {
  for (const [kind, type] of SMALLER) {
    if (!document.createElement("video").canPlayType(type)) continue;
    if (await playsWell(type, { width, height: Math.round((width * 9) / 16), bitrate: 12_000_000, framerate: 60 })) return kind;
  }
  return "h264";
}
/** The best kind for a clip of `width` points. */
export function kindFor(width: number) {
  const found = known.get(width) ?? look(width);
  known.set(width, found);
  return found;
}
/** A clip that has a small AV1 twin: the twin where this computer plays it well, else the clip itself. */
export const twinOf = async (file: string, width: number) => ((await kindFor(width)) === "av1" ? file.replace(/\.mp4$/, "-av1.mp4") : file);
