import { expect, test } from "vitest";
import { codecOf, filmAbout, formatOf } from "./film-format";

test("the quality counts pixels along the short side, whatever the shape", () => {
  const size = (shape: "16:9" | "9:16" | "1:1", quality: "1080" | "2160") => {
    const { width, height } = formatOf({ shape, quality, frames: "60" });
    return [width, height];
  };
  expect(size("16:9", "1080")).toEqual([1920, 1080]);
  expect(size("9:16", "1080")).toEqual([1080, 1920]);
  expect(size("1:1", "2160")).toEqual([2160, 2160]);
  expect(size("16:9", "2160")).toEqual([3840, 2160]);
});

test("a format names the H.264 level a player needs to keep up with it", () => {
  const named = (quality: "1080" | "2160", frames: "30" | "60" | "120", plainest?: boolean) => codecOf(formatOf({ shape: "16:9", quality, frames }), plainest);
  expect(named("1080", "30")).toBe("avc1.640028");
  expect(named("1080", "60")).toBe("avc1.64002a");
  expect(named("1080", "120")).toBe("avc1.640033");
  expect(named("2160", "60")).toBe("avc1.640034");
  expect(named("2160", "120")).toBe("avc1.64003c");
  expect(named("1080", "60", true)).toBe("avc1.42402a");
});

test("the window says what the video will be, with a size it hardly ever passes", () => {
  expect(filmAbout({ width: 1920, height: 1080, fps: 60, bitrate: 19_000_000 }, 24.84)).toBe("24.8 s · 1920 × 1080 · up to 62 MB");
  expect(filmAbout({ width: 1080, height: 1080, fps: 24, bitrate: 400_000 }, 2)).toBe("2.0 s · 1080 × 1080 · up to 110 kB");
});
