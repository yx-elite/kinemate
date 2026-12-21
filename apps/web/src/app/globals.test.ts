import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./globals.css", import.meta.url), "utf8");

describe("globals.css", () => {
  it("writes no colour values, only @kinemate/design tokens", () => {
    const colours = css.match(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color)\(/gi) ?? [];
    expect(colours).toEqual([]);
  });

  it("keeps the code font for code: only the font's own slot and the `code` recipe name it", () => {
    const named = [...css.matchAll(/^.*--font-geist-mono.*$/gm)].map(([line]) => line.trim());
    expect(named).toEqual(["--font-mono: var(--font-geist-mono);", "font-family: var(--font-geist-mono);"]);
    expect(css).toMatch(/@utility code \{[^}]*font-family: var\(--font-geist-mono\);/);
  });

  it("gives every shadcn colour a --km- token", () => {
    const shadcn = [...css.matchAll(/^\s+--(background|foreground|card|popover|primary|secondary|muted|accent|destructive|border|input|ring)[\w-]*:\s*(.+);$/gm)];
    expect(shadcn.length).toBeGreaterThan(0);
    for (const [line, , value] of shadcn) expect(value, line.trim()).toMatch(/^var\(--km-[\w-]+\)$/);
  });
});
