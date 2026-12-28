import type { VideoChoices, VideoStyleChoice, VisualStyle } from "@kinemate/schema";
import type { RaysTiming } from "@kinemate/viewer";

/** The video style to draw, from the Look page's style, the saved choice and the computer's chip. */
export function resolveVideoStyle({ own, choice, plain, noRays }: { own: VisualStyle; choice: VideoStyleChoice; plain: boolean; noRays: boolean }): VisualStyle {
  const wanted: VisualStyle = plain ? "shaded" : choice === "own" ? own : choice;
  return wanted === "raytraced" && noRays ? "realistic" : wanted;
}

/** Films longer than 30 min show one link to make them quicker, if a setting can help. */
export const LONG_FILM_SECONDS = 30 * 60;

/** Three spread moments along a film used to measure its speed on this computer. */
export const ESTIMATE_AT = [0.15, 0.5, 0.85] as const;

/** Measured ratios on Apple M4: 4K to 1080p (~3.6x faster), Best to Good (~0.42x time). */
const FOUR_K_FACTOR = 3.6;
const GOOD_VS_BEST_FACTOR = 0.42;

/** Typical in-place transform update in ms, used when a test picture happened to land on a shot rebuild. */
const WARM_BUILD_MS = 50;

/** Seconds a film will take: pictures times seconds per picture. */
export function estimateFilmSeconds({ seconds, fps, perFrame }: { seconds: number; fps: number; perFrame: number }): number {
  return Math.max(1, Math.round(seconds * fps)) * perFrame;
}

/** Warm seconds a picture from the 3 test pictures, leaving out the first one's setup and any one-off shot rebuild. */
export function perFrameFrom(samples: readonly RaysTiming[]): number {
  const warm = samples.length > 1 ? samples.slice(1) : samples;
  const warmMs = warm.map((sample) => sample.copy + (sample.rebuilt ? Math.min(sample.build, WARM_BUILD_MS) : sample.build) + sample.trace + sample.denoise);
  return warmMs.reduce((sum, one) => sum + one, 0) / Math.max(1, warmMs.length) / 1000;
}

/** Moving average of recent picture times (in seconds), so a hot graphics chip stays honest. */
export const emaPerFrame = (previous: number | undefined, latest: number, alpha = 0.25): number => (previous === undefined ? latest : previous * (1 - alpha) + latest * alpha);

export type QuickerHint = {
  key: "hint24fps" | "hint1080p" | "hintGood";
  change: Partial<VideoChoices>;
  nextSeconds: number;
};

/** The single change that saves the most time on a film over 30 min, or null when nothing helps enough. */
export function quickerHint(choices: Pick<VideoChoices, "frames" | "quality" | "raysQuality">, currentSeconds: number, perFrame: number, filmSeconds: number): QuickerHint | null {
  if (currentSeconds <= LONG_FILM_SECONDS || filmSeconds <= 0 || perFrame <= 0) return null;
  const fps = Number(choices.frames);
  const candidates: QuickerHint[] = [];
  if (fps > 24) {
    candidates.push({ key: "hint24fps", change: { frames: "24" }, nextSeconds: estimateFilmSeconds({ seconds: filmSeconds, fps: 24, perFrame }) });
  }
  if (choices.quality === "2160") {
    candidates.push({ key: "hint1080p", change: { quality: "1080" }, nextSeconds: estimateFilmSeconds({ seconds: filmSeconds, fps, perFrame: perFrame / FOUR_K_FACTOR }) });
  }
  if (choices.raysQuality === "best") {
    candidates.push({ key: "hintGood", change: { raysQuality: "good" }, nextSeconds: estimateFilmSeconds({ seconds: filmSeconds, fps, perFrame: perFrame * GOOD_VS_BEST_FACTOR }) });
  }
  const best = candidates.sort((a, b) => a.nextSeconds - b.nextSeconds)[0];
  return best && best.nextSeconds < currentSeconds * 0.8 ? best : null;
}
