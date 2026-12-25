import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEST_LANGUAGE } from "./languages.ts";
import { setLocale } from "./locale.ts";
import { t } from "./t.ts";

// Texts of its own, so no change of a real one breaks these tests.
vi.mock("./en/index.ts", () => ({
  en: { parts: { title: "Parts", size: "Size: {{size}} mm", named: "{{name}} moves", found_one: "{{count}} part in {{file}}", found_other: "{{count}} parts in {{file}}" } },
}));
vi.mock("./zh-CN.json", () => ({ default: { parts: { named: "{{name}} 会移动", found_other: "{{file}} 中有 {{count}} 个零件" } } }));
const text = t as unknown as (key: string, values?: Record<string, string | number>) => string;

beforeEach(() => setLocale("en"));
afterEach(() => setLocale("en"));

describe("t", () => {
  it("picks the form of a count, and writes numbers the way the reader does", () => {
    expect(text("parts.found", { count: 1, file: "cell.step" })).toBe("1 part in cell.step");
    expect(text("parts.found", { count: 1200, file: "cell.step" })).toBe("1,200 parts in cell.step");
    expect(text("parts.size", { size: 0.12345 })).toBe("Size: 0.123 mm");
    setLocale("en-IN");
    expect(text("parts.found", { count: 120000, file: "cell.step" })).toBe("1,20,000 parts in cell.step");
  });

  it("follows the locale at once, and shows English for a text the translation lacks", () => {
    setLocale("zh-CN");
    expect(text("parts.found", { count: 1, file: "cell.step" })).toBe("cell.step 中有 1 个零件");
    expect(text("parts.title")).toBe("Parts");
    // Two Chinese letters have no space between them, but a name keeps its own.
    expect(text("parts.named", { name: "Lifter" })).toBe("Lifter 会移动");
    expect(text("parts.named", { name: "升降 平台" })).toBe("升降 平台会移动");
    setLocale("fr");
    expect(text("parts.named", { name: "Lifter" })).toBe("Lifter moves");
  });

  it("puts a name in as it is, whatever a STEP file calls a part", () => {
    for (const name of ["<b>Bolt</b> & 'nut'", "$t(parts.title)", "{{size}}", "$& $1", "螺栓 M8×20"]) expect(text("parts.named", { name })).toBe(`${name} moves`);
  });

  it("makes the test language from the English", () => {
    setLocale(TEST_LANGUAGE);
    expect(text("parts.title")).toMatch(/^\[Pårtš .+\]$/);
    expect(text("parts.named", { name: "Lifter" })).toMatch(/^\[Lifter mövéš .+\]$/);
    expect(text("parts.found", { count: 1200, file: "cell.step" })).toMatch(/^\[1,200 pårtš îñ cell\.step .+\]$/);
  });
});
