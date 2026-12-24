import type { VideoChoices } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { fileSize } from "@/lib/file-size";
import { seconds as secondsText } from "@/lib/module-facts";

/** What a video is made as: how big each picture is, how many a second, and how many bits a second they may take. */
export type FilmFormat = { width: number; height: number; fps: number; bitrate: number };

/** Each shape as sides: how wide for how high. */
const SIDES: Record<VideoChoices["shape"], [wide: number, high: number]> = { "16:9": [16, 9], "9:16": [9, 16], "1:1": [1, 1] };
export const ratioOf = (shape: VideoChoices["shape"]) => SIDES[shape][0] / SIDES[shape][1];

/** Bits for each pixel of a picture at one a second. More pictures a second differ less from each other, so each then takes fewer. */
const BITS = 0.43;

export function formatOf({ shape, quality, frames }: Pick<VideoChoices, "shape" | "quality" | "frames">): FilmFormat {
  const [wide, high] = SIDES[shape];
  const side = Number(quality) / Math.min(wide, high);
  const [width, height, fps] = [Math.round(side * wide), Math.round(side * high), Number(frames)];
  return { width, height, fps, bitrate: Math.round(width * height * fps ** 0.75 * BITS) };
}

/** What each level of H.264 allows: 16 × 16 squares in a picture, and in a second. A player reads from it whether it can keep up. */
const LEVELS = [
  { level: "28", picture: 8_192, second: 245_760 },
  { level: "2a", picture: 8_704, second: 522_240 },
  { level: "32", picture: 22_080, second: 589_824 },
  { level: "33", picture: 36_864, second: 983_040 },
  { level: "34", picture: 36_864, second: 2_073_600 },
  { level: "3c", picture: 139_264, second: 4_177_920 },
];

/** The name of the H.264 kind that fits a format. Safari stalls on any but the plainest profile. */
export function codecOf({ width, height, fps }: FilmFormat, plainest = false): string {
  const squares = Math.ceil(width / 16) * Math.ceil(height / 16);
  const { level } = LEVELS.find(({ picture, second }) => squares <= picture && squares * fps <= second) ?? LEVELS.at(-1)!;
  return `avc1.${plainest ? "4240" : "6400"}${level}`;
}

/** A video can come out a little bigger than asked for. */
const ROOM = 1.05;
/** What a video will be, such as "24.8 s · 1920 × 1080 · up to 60 MB". Where little moves, such as before a camera that stands still, it gets far smaller. */
export function filmAbout({ width, height, bitrate }: FilmFormat, seconds: number): string {
  const bytes = ((bitrate * seconds) / 8) * ROOM;
  // Two digits that count: it is a guess.
  const step = 10 ** Math.max(0, Math.floor(Math.log10(bytes)) - 1);
  return `${secondsText(seconds)} · ${width} × ${height} · ${t("share.video.upTo", { size: fileSize(Math.ceil(bytes / step) * step) })}`;
}
