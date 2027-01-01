import { expect, type Page, test } from "@playwright/test";
import { apart, drawn } from "./drawn.ts";
import { open } from "./open.ts";

// The picture and the film are one plain colour each here, so the test knows what the window must show, also where the real files are missing.
const PICTURE = [0, 192, 96],
  FILM = [208, 64, 32];
const rgb = (colour: number[]) => `rgb(${colour.join(" ")})`;

/** Puts a film of one colour in the place of the preview. */
const runFilm = (page: Page) =>
  page.locator(".cinema video").evaluate(async (video: HTMLVideoElement, colour) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 320, height: 180 }),
      pen = canvas.getContext("2d")!,
      draw = () => {
        pen.fillStyle = colour;
        pen.fillRect(0, 0, 320, 180);
      };
    draw();
    setInterval(draw, 30);
    video.srcObject = canvas.captureStream();
    await video.play();
  }, rgb(FILM));
/** To the place where the film fills the window. */
const fills = (page: Page) =>
  page.locator(".first").evaluate((el: HTMLElement) => scrollTo({ top: (el.offsetHeight - innerHeight) * 0.8, behavior: "instant" }));
/** How far the window is from a colour, under the title. A browser may change a film's colours a little. */
const off = async (page: Page, colour: number[]) => {
  const { width, height } = page.viewportSize()!;
  return apart([...colour, 255], await drawn(page, { x: width / 2, y: Math.round(height * 0.7), width: 4, height: 4 }));
};

for (const colorScheme of ["light", "dark"] as const)
  for (const [shape, viewport] of Object.entries({ wide: { width: 1710, height: 932 }, high: { width: 1440, height: 1100 } }))
    test.describe(`${colorScheme}, in a ${shape} window`, () => {
      test.use({ colorScheme, viewport });
      test("the film shows once it fills the window, also on the way back", async ({ page }) => {
        await page.route("**/film/preview-*.mp4", (route) => route.abort());
        await page.route("**/film/preview-*.avif", (route) =>
          route.fulfill({
            contentType: "image/svg+xml",
            body: `<svg xmlns="http://www.w3.org/2000/svg" width="2560" height="1440"><path fill="${rgb(PICTURE)}" d="M0 0h2560v1440H0z"/></svg>`,
          }),
        );
        await open(page, "/?power=strong");
        await fills(page);
        await expect.poll(() => off(page, PICTURE)).toBeLessThan(30);
        await runFilm(page);
        await expect.poll(() => off(page, FILM)).toBeLessThan(30);
        for (const away of [4, 0]) {
          await page.evaluate((windows) => scrollTo({ top: windows * innerHeight, behavior: "instant" }), away);
          await page.waitForTimeout(400);
          await fills(page);
          await expect.poll(() => off(page, FILM)).toBeLessThan(30);
        }
      });
    });
