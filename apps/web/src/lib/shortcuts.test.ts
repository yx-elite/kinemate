import { setLocale } from "@kinemate/words";
import { describe, expect, it, vi } from "vitest";
import { openPage } from "@/testing/open-page";
import { ariaKeys, isAppleAgent, keysForFilm, keysOf, keyText, pressed, shortcutPage, SHORTCUTS, shortcutsOf, shortcutText, useShortcutNames } from "./shortcuts";

const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const WINDOWS_CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const WINDOWS_EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";

/** A key press as the browser reports it, with only what `pressed` reads. */
const press = (key: string, held: Partial<Record<"metaKey" | "ctrlKey" | "shiftKey" | "altKey", boolean>> = {}) => ({ key, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...held }) as KeyboardEvent;

describe("shortcuts", () => {
  it("shows ⌘ on a Mac or iPad and Ctrl on Windows", () => {
    expect([MAC_SAFARI, IPAD, WINDOWS_CHROME, WINDOWS_EDGE].map((agent) => shortcutText("search", isAppleAgent(agent)))).toEqual(["⌘K", "⌘K", "Ctrl+K", "Ctrl+K"]);
  });

  it("writes a Mac's signs in Apple's order, and Windows' words with a plus", () => {
    expect(shortcutText("saveVersion", true)).toBe("⌥⌘S");
    expect(shortcutText("saveVersion", false)).toBe("Ctrl+Alt+S");
    expect(shortcutText("previousTab", true)).toBe("⌃⇧Tab");
    expect(shortcutText("reopenTab", false)).toBe("Ctrl+Shift+T");
    expect(shortcutText("pickTab", true)).toBe("⌘1–9");
    expect(shortcutText("nudgeStep", false)).toBe("Shift+← Shift+→");
    expect(keyText("shift+3", true)).toBe("⇧3");
  });

  it("gives Windows its own keys where they differ", () => {
    expect(keysOf("redo", true)).toBe("mod+shift+z");
    expect(keysOf("redo", false)).toBe("mod+y");
    expect(ariaKeys(keysOf("redo", true), true)).toBe("Meta+Shift+Z");
    expect(ariaKeys(keysOf("redo", false), false)).toBe("Control+Y");
  });

  it("hears a key press only with the keys held that the shortcut names", () => {
    expect(pressed(press("k", { metaKey: true }), "mod+k")).toBe(true);
    expect(pressed(press("k", { ctrlKey: true }), "mod+k")).toBe(true);
    expect(pressed(press("k"), "mod+k")).toBe(false);
    expect(pressed(press("T", { ctrlKey: true, shiftKey: true }), "mod+shift+t")).toBe(true);
    expect(pressed(press("t", { ctrlKey: true }), "mod+shift+t")).toBe(false);
    expect(pressed(press("\\", { metaKey: true }), SHORTCUTS.sidePanel.keys)).toBe(true);
    // With ⌥ a Mac may name the letter it types, and on Windows AltGr types letters of its own.
    const composed = (key: string, held: object) => ({ ...press(key, { altKey: true, ...held }), code: "KeyA" }) as KeyboardEvent;
    expect([composed("a", { metaKey: true }), composed("å", { metaKey: true }), composed("ą", { ctrlKey: true }), composed("q", { metaKey: true })].map((event) => pressed(event, "mod+alt+a"))).toEqual([true, true, false, false]);
    expect(pressed(press("Home"), SHORTCUTS.cycleStart.keys)).toBe(true);
    expect(pressed(press("Home", { shiftKey: true }), SHORTCUTS.cycleStart.keys)).toBe(false);
    // "?" needs Shift on some keyboards and not on others.
    expect(pressed(press("?", { shiftKey: true }), SHORTCUTS.shortcuts.keys)).toBe(true);
    expect(pressed(press("?"), SHORTCUTS.shortcuts.keys)).toBe(true);
  });

  it("lists a module page's own groups, and none on other pages", () => {
    expect(shortcutPage("/workspaces/a/modules/infeed/model", "?view=motion")).toMatchObject({ page: "motion", areas: ["timeline", "chat", "view", "parts", "module", "versions", "tour"] });
    // Overview and Versions save a version too, and have none of the stage's keys.
    expect(shortcutPage("/workspaces/a/modules/infeed", "")).toMatchObject({ page: "overview", areas: ["versions"] });
    expect(shortcutPage("/workspaces/a/modules/infeed/versions", "")).toMatchObject({ page: "versions", areas: ["versions"] });
    expect(shortcutPage("/workspaces/a/modules/infeed/model", "")?.page).toBe("model");
    expect(shortcutPage("/settings", "")).toBeNull();
  });

  it("says what the keys that hide parts do now: for you, or in the film while the stage shows that", async () => {
    setLocale("en");
    const page = await openPage(useShortcutNames);
    const names = () => (["hide", "showAll", "showOnly", "fit"] as const).map((id) => page.now(id));
    const own = names();
    expect(own).toEqual(["Hide or show selected parts", "Show all parts", "Show only selected parts", "Fit to screen"]);
    await page.does(() => keysForFilm(true));
    expect(names()).toEqual(["Hide or show selected parts in the tour", "Show all parts in the tour", "Show only selected parts, in Free view", "Fit to screen"]);
    await page.does(() => keysForFilm(false));
    expect(names()).toEqual(own);
    vi.unstubAllGlobals();
  });

  it("lists the tabs' shortcuts only in the desktop app", () => {
    expect(shortcutsOf("tabs", false)).toEqual([]);
    expect(shortcutsOf("tabs", true)).toContain("reopenTab");
  });

  it("gives no two shortcuts the same keys", () => {
    const all = Object.values(SHORTCUTS).flatMap((shortcut) => shortcut.keys.split(" "));
    expect(new Set(all).size).toBe(all.length);
  });
});
