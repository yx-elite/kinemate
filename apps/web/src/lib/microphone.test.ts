import { expect, it } from "vitest";
import { microphoneProblem } from "./microphone";

it("says how to allow a blocked microphone in a browser, and in the desktop app, which has no address to click beside", () => {
  const words = microphoneProblem(new DOMException("Permission denied", "NotAllowedError"));
  expect(words).toContain("your computer's privacy settings");
  expect(words).toContain("or your browser");
});
