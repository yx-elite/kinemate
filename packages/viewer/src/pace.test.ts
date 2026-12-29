import { describe, expect, it } from "vitest";
import { createEase, createPace, createRest, DETAILED, EASE_FRAMES, EASE_SETTLES, LEAST_SHARE, sharpnessOf, SLOW_BELOW, SLOW_REPORTS } from "./pace.ts";

const slow = SLOW_BELOW - 1;

/** A pace that has seen one slow report fewer than it takes. */
function almostSlow(pace = createPace()) {
  for (let report = 1; report < SLOW_REPORTS; report++) expect(pace.saw(slow)).toBe(false);
  return pace;
}

describe("createPace", () => {
  it("says the picture is slow only after enough slow reports in a row", () => {
    expect(almostSlow().saw(slow)).toBe(true);
  });

  it("starts again after one fast report, so a single hitch never counts", () => {
    const pace = almostSlow();
    expect(pace.saw(SLOW_BELOW)).toBe(false);
    expect(almostSlow(pace).saw(slow)).toBe(true);
  });

  it("keeps its count while the model stands still, and loses it when told to start again", () => {
    const pace = almostSlow();
    expect(pace.saw(null)).toBe(false);
    expect(pace.saw(slow)).toBe(true);
    almostSlow(pace).again();
    expect(pace.saw(slow)).toBe(false);
  });
});

describe("createEase", () => {
  /** Draws moving pictures at `fps`, enough to be judged also right after a change, and says whether the share changed. */
  const run = (ease: ReturnType<typeof createEase>, fps: number) => {
    const share = ease.share;
    for (let picture = 0; picture < EASE_FRAMES + EASE_SETTLES && ease.share === share; picture++) ease.took(1 / fps);
    return ease.share !== share;
  };

  it("leaves a smooth picture as sharp as it is", () => {
    const ease = createEase();
    expect(run(ease, 60)).toBe(false);
    expect(ease.share).toBe(1);
  });

  it("takes pixels off a rough one, more when that is not enough yet, and never below the least", () => {
    const ease = createEase();
    expect(run(ease, 40)).toBe(true);
    const first = ease.share;
    expect(first).toBeLessThan(1);
    // Faster, but not smooth.
    expect(run(ease, 47)).toBe(true);
    expect(ease.share).toBeLessThan(first);
    ease.rest();
    run(ease, 10);
    expect(ease.share).toBe(LEAST_SHARE);
  });

  it("gives them back when fewer pixels make it no faster, and leaves it then", () => {
    const ease = createEase();
    run(ease, 30);
    expect(run(ease, 30)).toBe(true);
    expect(ease.share).toBe(1);
    expect(run(ease, 20)).toBe(false);
    expect(ease.share).toBe(1);
    // Another machine starts over.
    ease.again();
    expect(run(ease, 30)).toBe(true);
  });

  it("does not count the hitch of its own change", () => {
    const ease = createEase();
    run(ease, 40);
    const share = ease.share;
    ease.took(0.15);
    for (let picture = 1; picture < EASE_FRAMES + EASE_SETTLES; picture++) ease.took(1 / 60);
    expect(ease.share).toBe(share);
  });

  it("keeps the pixels of a realistic picture until it is clearly slow", () => {
    const at = (fps: number, speed?: typeof DETAILED) => {
      const ease = createEase();
      for (let picture = 0; picture < EASE_FRAMES; picture++) ease.took(1 / fps, speed);
      return ease.share;
    };
    expect(at(40)).toBeLessThan(1);
    expect(at(40, DETAILED)).toBe(1);
    expect(at(30, DETAILED)).toBeLessThan(1);
    expect(at(30, DETAILED)).toBeGreaterThan(at(30));
  });

  it("does not take two slow pictures among fast ones for a slow computer", () => {
    const ease = createEase();
    for (let picture = 0; picture < EASE_FRAMES; picture++) ease.took(picture < 2 ? 0.15 : 1 / 60);
    expect(ease.share).toBe(1);
  });

  it("counts each movement on its own, and skips a long wait", () => {
    const ease = createEase();
    run(ease, 40);
    const share = ease.share;
    // A glide that was cheaper, then the cycle that costs more: no proof that fewer pixels don't help.
    ease.rest();
    expect(run(ease, 55)).toBe(false);
    expect(ease.share).toBe(share);
    ease.took(3);
    expect(ease.share).toBe(share);
  });
});

describe("sharpnessOf", () => {
  const rests = { moving: false, busy: false, share: 0.8 };
  const fullHd = 1920 * 1040;
  const retina = 2880 * 1720;

  it("draws the chosen sharpness while the picture rests, and at most the screen's own while it moves", () => {
    expect(sharpnessOf(1.5, fullHd, rests)).toBe(1.5);
    expect(sharpnessOf(1.5, fullHd, { moving: true, busy: false, share: 1 })).toBe(1);
    expect(sharpnessOf(0.75, fullHd, { moving: true, busy: false, share: 0.8 })).toBeCloseTo(0.6);
  });

  it("never draws more pixels than the graphics chip can keep up with on a sharp screen", () => {
    expect(sharpnessOf(1.5, retina, rests) ** 2 * retina).toBeCloseTo(8_000_000, -1);
    // A part that blinks draws the whole picture again thirty times a second.
    expect(sharpnessOf(1.5, retina, { ...rests, busy: true }) ** 2 * retina).toBeCloseTo(4_500_000, -1);
    expect(sharpnessOf(1.5, fullHd, { ...rests, busy: true })).toBe(1.5);
  });

  it("keeps a small picture sharp while it moves", () => {
    expect(sharpnessOf(2, 600 * 400, { moving: true, busy: true, share: 1 })).toBe(2);
  });
});

describe("createRest", () => {
  const drawn = () => false;

  it("rests for as long as the picture took, so half of the time is left for the rest of the computer", () => {
    const rest = createRest();
    expect(rest.rests(0, drawn)).toBe(false);
    rest.drew(0);
    expect(rest.rests(50, () => true)).toBe(true);
    expect(rest.rests(100, drawn)).toBe(true);
    expect(rest.rests(190, drawn)).toBe(true);
    expect(rest.rests(200, drawn)).toBe(false);
  });

  it("goes on soon after a tab that was away for a minute", () => {
    const rest = createRest();
    rest.drew(0);
    expect(rest.rests(60_000, drawn)).toBe(true);
    expect(rest.rests(60_500, drawn)).toBe(false);
  });
});
