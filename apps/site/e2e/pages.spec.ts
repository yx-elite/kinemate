import { expect, test } from "@playwright/test";
import { inEveryLanguage, open } from "./open.ts";

inEveryLanguage((path, _, title) => {
  test(`${path} opens with no error, and asks no other website for anything`, async ({ page, baseURL }) => {
    const faults: string[] = [];
    page.on("pageerror", ({ message }) => faults.push(message));
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (/^http/.test(url.protocol) && url.origin !== baseURL) faults.push(`asks ${url.origin}`);
    });
    // The big files may be missing on this computer (docs/site.md).
    page.on("response", (answer) => {
      const { pathname } = new URL(answer.url());
      if (answer.status() >= 400 && !pathname.startsWith("/media/")) faults.push(`${answer.status()} ${pathname}`);
    });
    await open(page, path);
    await expect(page).toHaveTitle(title);
    await expect(page.locator("h1")).toBeVisible();
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await expect(page.locator("footer")).toBeInViewport();
    expect(faults).toEqual([]);
  });
});

test("an address that leads nowhere gets the page for it", async ({ page }) => {
  const answer = await page.goto("/nowhere/");
  expect(answer?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
  await expect(page.getByRole("heading", { level: 2, name: "找不到页面" })).toBeVisible();
  await expect(page.getByRole("link", { name: "前往主页" })).toHaveAttribute("href", "/zh/");
  await page.getByRole("link", { name: "Go to the home page" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Your STEP");
});

test.describe("with no script", () => {
  test.use({ javaScriptEnabled: false });
  test("all words, the pictures' places and both downloads are there", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const id of ["film", "motion", "ai", "look", "compare", "share", "facts", "download"]) {
      const section = page.locator(`#${id}`);
      await section.scrollIntoViewIfNeeded();
      await expect(section).toBeVisible();
    }
    // Nothing stands out at the side.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    for (const name of ["Mac", "Windows"]) await expect(page.locator("#download").getByRole("link", { name: new RegExp(name) }).first()).toBeVisible();
  });
});
