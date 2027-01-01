// The round button that goes back to the top, and leads on from the first screen.
import { expect, test } from "@playwright/test";
import { open } from "./open.ts";

test.use({ viewport: { width: 1440, height: 900 } });

test("the button at the foot leads on again once the page is back at its top", async ({ page }) => {
  await open(page);
  const next = page.getByRole("button", { name: "Scroll to the next section" });
  await expect(next).toBeVisible();
  const place = () => page.locator(".corner").evaluate((el) => Math.round(el.getBoundingClientRect().left)),
    first = await place();
  for (const top of [4000, 9000, 0]) {
    await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), top);
    await page.waitForTimeout(400);
  }
  await expect.poll(place).toBe(first);
  await page.waitForTimeout(700);
  expect(await place()).toBe(first);
});
for (const [width, height] of [
  [360, 740],
  [390, 844],
  [768, 1024],
  [820, 1180],
  [1024, 1366],
  [1100, 760],
  [1440, 900],
])
  test(`at the end of the page it covers nothing of the footer, ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await expect(page.locator(".corner[data-on]")).toBeInViewport();
    const covered = () =>
      page.evaluate(() => {
        const button = document.querySelector(".corner")!.getBoundingClientRect(),
          meets = (el: Element) => {
            const inside = document.createRange();
            inside.selectNodeContents(el);
            return [el.getBoundingClientRect(), ...inside.getClientRects()].some(
              ({ left, right, top, bottom }) => left < button.right && right > button.left && top < button.bottom && bottom > button.top,
            );
          };
        return [...document.querySelectorAll(".foot :is(a, h3)")].filter(meets).map((el) => el.getAttribute("aria-label") ?? el.textContent);
      });
    await expect.poll(covered).toEqual([]);
  });
