// The last section: the big key stands beside the words, and never under them.
import { expect, test } from "@playwright/test";
import { LANGUAGES, pathIn } from "../src/shared/language/language.ts";
import { open } from "./open.ts";

const WIDE = [780, 900, 1000, 1100, 1280, 1712],
  HIGH = [560, 760];
/** What the page knows of the computer, and the room between the key and the words there, in px. On any other one it shows both downloads, and nobody knows
    the fonts there, so the buttons are longer. */
const ROOM = { mac: 32, windows: 32, other: 16 },
  /** How far the key drifts with the mouse, in px. */
  DRIFTS = 9;

for (const language of LANGUAGES) {
  const path = pathIn(language, "/");
  test(`no word and no button of ${path} covers the last key`, async ({ page }) => {
    await open(page, path);
    for (const width of WIDE)
      for (const height of HIGH) {
        await page.setViewportSize({ width, height });
        for (const [computer, least] of Object.entries(ROOM)) {
          const room = await page.locator("#download").evaluate((box, computer) => {
            document.documentElement.dataset.os = computer;
            const ends = [...box.querySelectorAll(".section-title, .gets, .download-stays")].flatMap((el) => {
                const words = document.createRange();
                words.selectNodeContents(el);
                return [...words.getClientRects(), ...[...el.querySelectorAll("a")].map((one) => one.getBoundingClientRect())].map(({ right }) => right);
              }),
              key = box.querySelector(".download-key")!.getBoundingClientRect();
            // The block and its cable start this far into the picture.
            return key.left + key.width * 0.353 - Math.max(...ends);
          }, computer);
          expect(room, `${width} × ${height} on ${computer}`).toBeGreaterThanOrEqual(least + DRIFTS);
        }
      }
  });
}
