import { describe, expect, it } from "vitest";
import { isAppleAgent, keysOf, SHORTCUTS } from "./shortcuts";

const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const WINDOWS_CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const WINDOWS_EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";

describe("shortcuts", () => {
  it("shows ⌘ on a Mac or iPad and Ctrl on Windows", () => {
    expect([MAC_SAFARI, IPAD, WINDOWS_CHROME, WINDOWS_EDGE].map((agent) => keysOf(SHORTCUTS.search, isAppleAgent(agent)))).toEqual(["⌘K", "⌘K", "Ctrl+K", "Ctrl+K"]);
  });
});
