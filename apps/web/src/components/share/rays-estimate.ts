import type { VideoChoices, VideoStyleChoice, VisualStyle } from "@kinemate/schema";
import type { RaysTiming } from "@kinemate/viewer";

/** Resolves the effective video style from the Look page's style, saved choice, and graphics capabilities. Never mutates saved settings. */
export function resolveVideoStyle({ own, choice, plain, noRays }: { own: VisualStyle; choice: VideoStyleChoice; plain: boolean; noRays: boolean }): VisualStyle {
  const wanted: VisualStyle = plain ? "shaded" : choice === "own" ? own : choice;
  return wanted === "raytraced" && noRays ? "realistic" : wanted;
}

/** A film estimated longer than this (30 min) shows one calm hint to shorten it, if a choice can help. */
export const LONG_FILM_SECONDS = 30 * 60;

/** Three spread moments along a film used to measure its render speed on this computer. */
export const ESTIMATE_AT = [0.15, 0.5, 0.85] as const;

/** Measured warm-frame ratios on Apple M4 (stage 1): 4K -> 1080p (~3.6x faster), Best -> Good (~0.42x time). */
const FOUR_K_FACTOR = 3.6;
const GOOD_VS_BEST_FACTOR = 0.42;

/** Typical in-place TLAS refit time in ms, used when a spread sample happened to land on a shot rebuild. */
const WARM_BUILD_MS = 50;

/** Total export time in seconds: `pictures * perFrame + start`. */
export function estimateFilmSeconds({ seconds, fps, perFrame, start = 0 }: { seconds: number; fps: number; perFrame: number; start?: number }): number {
  const frames = Math.max(1, Math.round(seconds * fps));
  return frames * perFrame + start;
}

/**
 * Extracts warm seconds per picture and cold-start overhead from the 3 spread test pictures.
 * Leaves out the first picture's cold setup (copy/BVH/compile) and any one-off shot-change rebuild.
 */
export function perFrameFrom(samples: readonly RaysTiming[]): { perFrame: number; coldStart: number } {
  const warm = samples.length > 1 ? samples.slice(1) : samples;
  const warmMs = warm.map((sample) => sample.copy + (sample.rebuilt ? Math.min(sample.build, WARM_BUILD_MS) : sample.build) + sample.trace + sample.denoise);
  const avgWarmMs = warmMs.reduce((sum, one) => sum + one, 0) / Math.max(1, warmMs.length);
  const first = samples[0];
  const coldStart = first && samples.length > 1 ? Math.max(0, (first.total - avgWarmMs) / 1000) : 0;
  return { perFrame: avgWarmMs / 1000, coldStart };
}

/** Exponential moving average of recent frame times (in seconds), so a warming GPU stays honest. */
export const emaPerFrame = (previous: number | undefined, latest: number, alpha = 0.25): number => (previous === undefined ? latest : previous * (1 - alpha) + latest * alpha);

export type QuickerHint = {
  key: "hint24fps" | "hint1080p" | "hintGood";
  change: Partial<VideoChoices>;
  nextSeconds: number;
};

/**
 * One-click suggestion for a ray traced film estimated over 30 minutes: returns the single setting
 * change that saves the most time, or null when the film is short enough or nothing left helps.
 */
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
