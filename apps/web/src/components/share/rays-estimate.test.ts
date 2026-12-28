import { liveStyle, RAYS_SAMPLES, USUAL_VIDEO, type VideoChoices } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { approxTime } from "@/lib/time-left";
import { emaPerFrame, estimateFilmSeconds, LONG_FILM_SECONDS, perFrameFrom, quickerHint, resolveVideoStyle } from "./rays-estimate";

// Measured warm seconds per picture on Apple M4 (57.1 s tour).
const TOUR_S = 57.1;
const HALL_1080_GOOD = 4.27;
const HALL_1080_BEST = 10.42;
const STUDIO_1080_GOOD = 2.32;
const HALL_4K_GOOD = 15.27;

describe("estimateFilmSeconds", () => {
  it("computes pictures * secondsPerFrame across measured M4 combinations", () => {
    const hall24Good = estimateFilmSeconds({ seconds: TOUR_S, fps: 24, perFrame: HALL_1080_GOOD });
    expect(hall24Good).toBeCloseTo(1370 * HALL_1080_GOOD, 2);
    expect(approxTime(hall24Good)).toBe("about 1 h 35 min");

    const hall30Good = estimateFilmSeconds({ seconds: TOUR_S, fps: 30, perFrame: HALL_1080_GOOD });
    expect(hall30Good).toBeCloseTo(1713 * HALL_1080_GOOD, 2);
    expect(approxTime(hall30Good)).toBe("about 2 h");

    const hall60Good = estimateFilmSeconds({ seconds: TOUR_S, fps: 60, perFrame: HALL_1080_GOOD });
    expect(hall60Good).toBeCloseTo(3426 * HALL_1080_GOOD, 2);
    expect(approxTime(hall60Good)).toBe("about 4 h 5 min");

    const studio24Good = estimateFilmSeconds({ seconds: TOUR_S, fps: 24, perFrame: STUDIO_1080_GOOD });
    expect(studio24Good).toBeCloseTo(1370 * STUDIO_1080_GOOD, 2);
    expect(approxTime(studio24Good)).toBe("about 53 min");

    const hall24Best = estimateFilmSeconds({ seconds: TOUR_S, fps: 24, perFrame: HALL_1080_BEST });
    expect(hall24Best).toBeCloseTo(1370 * HALL_1080_BEST, 2);
    expect(approxTime(hall24Best)).toBe("about 4 h");

    const hall4k24Good = estimateFilmSeconds({ seconds: TOUR_S, fps: 24, perFrame: HALL_4K_GOOD });
    expect(hall4k24Good).toBeCloseTo(1370 * HALL_4K_GOOD, 2);
    expect(approxTime(hall4k24Good)).toBe("about 5 h 50 min");
  });

  it("keeps at least 1 picture for very short durations", () => {
    expect(estimateFilmSeconds({ seconds: 0.01, fps: 24, perFrame: 4 })).toBe(4);
  });
});

describe("perFrameFrom", () => {
  it("drops the first picture's setup and clamps one-off shot rebuilds on warm pictures", () => {
    const perFrame = perFrameFrom([
      { copy: 4560, build: 300, trace: 5140, denoise: 670, total: 10670, rebuilt: true },
      { copy: 5, build: 47, trace: 3560, denoise: 660, total: 4272, rebuilt: false },
      { copy: 6, build: 290, trace: 3550, denoise: 660, total: 4506, rebuilt: true },
    ]);
    expect(perFrame).toBeCloseTo((4272 + (6 + 50 + 3550 + 660)) / 2000, 3);
  });
});

describe("emaPerFrame", () => {
  it("seeds from the first sample and adapts smoothly when a GPU slows down", () => {
    const f1 = emaPerFrame(undefined, 4.0);
    expect(f1).toBe(4.0);
    const f2 = emaPerFrame(f1, 6.0);
    expect(f2).toBeCloseTo(4.5, 4);
    const f3 = emaPerFrame(f2, 6.0);
    expect(f3).toBeCloseTo(4.875, 4);
  });
});

describe("quickerHint", () => {
  const base: Pick<VideoChoices, "frames" | "quality" | "raysQuality"> = { frames: "24", quality: "1080", raysQuality: "good" };

  it("returns null at or under 30 minutes", () => {
    expect(quickerHint({ ...base, frames: "60" }, LONG_FILM_SECONDS, HALL_1080_GOOD, 10)).toBeNull();
  });

  it("returns null when already at 24 fps, 1080p, and Good", () => {
    const total = estimateFilmSeconds({ seconds: TOUR_S, fps: 24, perFrame: HALL_1080_GOOD });
    expect(quickerHint(base, total, HALL_1080_GOOD, TOUR_S)).toBeNull();
  });

  it("suggests 24 fps when at 60 fps and 1080p Good", () => {
    const total = estimateFilmSeconds({ seconds: TOUR_S, fps: 60, perFrame: HALL_1080_GOOD });
    const hint = quickerHint({ ...base, frames: "60" }, total, HALL_1080_GOOD, TOUR_S);
    expect(hint?.key).toBe("hint24fps");
    expect(hint?.change).toEqual({ frames: "24" });
    expect(approxTime(hint!.nextSeconds)).toBe("about 1 h 35 min");
  });

  it("suggests 1080p over 24 fps when 4K at 60 fps (3.6x beats 2.5x)", () => {
    const total = estimateFilmSeconds({ seconds: TOUR_S, fps: 60, perFrame: HALL_4K_GOOD });
    const hint = quickerHint({ frames: "60", quality: "2160", raysQuality: "good" }, total, HALL_4K_GOOD, TOUR_S);
    expect(hint?.key).toBe("hint1080p");
    expect(hint?.change).toEqual({ quality: "1080" });
  });

  it("suggests Good when at 24 fps, 1080p, Best", () => {
    const total = estimateFilmSeconds({ seconds: TOUR_S, fps: 24, perFrame: HALL_1080_BEST });
    const hint = quickerHint({ frames: "24", quality: "1080", raysQuality: "best" }, total, HALL_1080_BEST, TOUR_S);
    expect(hint?.key).toBe("hintGood");
    expect(hint?.change).toEqual({ raysQuality: "good" });
  });

  it("suggests 24 fps over Good when at 60 fps, 1080p, Best (0.40x beats 0.42x)", () => {
    const total = estimateFilmSeconds({ seconds: TOUR_S, fps: 60, perFrame: HALL_1080_BEST });
    const hint = quickerHint({ frames: "60", quality: "1080", raysQuality: "best" }, total, HALL_1080_BEST, TOUR_S);
    expect(hint?.key).toBe("hint24fps");
  });
});

describe("resolveVideoStyle and choices", () => {
  it("supports Look page ('own') being ray traced when the computer can trace", () => {
    expect(resolveVideoStyle({ own: "raytraced", choice: "own", plain: false, noRays: false })).toBe("raytraced");
    expect(resolveVideoStyle({ own: "realistic", choice: "raytraced", plain: false, noRays: false })).toBe("raytraced");
  });

  it("falls back raytraced (saved or own) to realistic when the computer can't trace", () => {
    expect(resolveVideoStyle({ own: "realistic", choice: "raytraced", plain: false, noRays: true })).toBe("realistic");
    expect(resolveVideoStyle({ own: "raytraced", choice: "own", plain: false, noRays: true })).toBe("realistic");
  });

  it("falls back to shaded when there is no graphics chip", () => {
    expect(resolveVideoStyle({ own: "raytraced", choice: "raytraced", plain: true, noRays: false })).toBe("shaded");
  });

  it("keeps HTML files Realistic when Look page is ray traced, and keeps Good/Best sample counts", () => {
    expect(liveStyle("raytraced")).toBe("realistic");
    expect(USUAL_VIDEO.raysQuality).toBe("good");
    expect(RAYS_SAMPLES).toEqual({ good: 8, best: 24 });
  });
});
