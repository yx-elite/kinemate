import { describe, expect, test } from "vitest";
import { AppSettings, DEFAULT_SETTINGS } from "./settings.ts";
import { FilmSet, RAYS_SAMPLES, ShareChoices, USUAL_SHARE, USUAL_VIDEO, VideoChoices } from "./share.ts";

describe("ray traced video schema", () => {
  test("VideoChoices allows raytraced and raysQuality, while ShareChoices stays live only", () => {
    const video = VideoChoices.parse({ ...USUAL_VIDEO, style: "raytraced", raysQuality: "best" });
    expect(video.style).toBe("raytraced");
    expect(video.raysQuality).toBe("best");
    expect(RAYS_SAMPLES).toEqual({ good: 8, best: 24 });

    expect(ShareChoices.safeParse({ ...USUAL_SHARE, style: "raytraced" }).success).toBe(false);
  });

  test("older settings.json without raysQuality defaults to good and preserves saved raytraced style", () => {
    const { raysQuality: _, ...olderVideo } = USUAL_VIDEO;
    const parsed = AppSettings.parse({ ...DEFAULT_SETTINGS, video: { ...olderVideo, style: "raytraced" } });
    expect(parsed.video.raysQuality).toBe("good");
    expect(parsed.video.style).toBe("raytraced");
  });

  test("FilmSet accepts raytraced as the Look page visual style", () => {
    expect(FilmSet.shape.style.parse("raytraced")).toBe("raytraced");
  });
});
