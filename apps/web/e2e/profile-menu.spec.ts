import { expect, type Page, test } from "@playwright/test";

const openMenu = async (page: Page) => {
  await page.getByRole("button", { name: "Your profile and settings" }).click();
  return page.getByRole("menu");
};

test.afterEach(async ({ request, baseURL }) => {
  await request.post("/api/settings", { data: { theme: "system" }, headers: { origin: baseURL! } });
});

test("your menu shows who you are, and Edit profile opens your profile", { tag: ["@home", "@settings"] }, async ({ page }) => {
  await page.goto("/");
  const menu = await openMenu(page);
  await expect(menu.getByText("Engineer A on Computer A")).toBeVisible();
  await menu.getByRole("menuitem", { name: "Edit profile" }).click();
  await expect(page).toHaveURL(/\/settings\/profile$/);
  await expect(page.getByLabel("Display name")).toBeVisible();
  await expect(page.getByRole("button", { name: "Your profile and settings" })).toHaveAttribute("aria-current", "page");
});

test("the theme changes from your menu and is saved", { tag: ["@home", "@settings"] }, async ({ page }) => {
  await page.goto("/");
  const menu = await openMenu(page);
  await expect(menu.getByRole("menuitemradio", { name: "Auto" })).toBeChecked();
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "POST");
  await menu.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect((await saved).ok()).toBe(true);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("Report a problem fills in the version and system, and nothing that names you", { tag: ["@home", "@settings"] }, async ({ page }) => {
  await page.goto("/");
  const menu = await openMenu(page);
  const href = (await menu.getByRole("menuitem", { name: "Report a problem" }).getAttribute("href"))!;
  expect(href).toMatch(/^https:\/\/github\.com\/[^/]+\/kinemate\/issues\/new\?/);
  const filled = new URL(href).searchParams;
  expect(filled.get("template")).toBe("bug_report.yml");
  expect(filled.get("version")).toMatch(/^\d+\.\d+\.\d+/);
  expect(filled.get("computer")).toMatch(/^(macOS|Windows|Linux)$/);
  const text = decodeURIComponent(href.replaceAll("+", " "));
  for (const personal of ["Engineer A", "Computer A", "e2e-home"]) expect(text).not.toContain(personal);
});

test("Keyboard shortcuts lists the shortcuts, and the Settings one works", { tag: ["@home", "@settings"] }, async ({ page }) => {
  await page.goto("/");
  const menu = await openMenu(page);
  await menu.getByRole("menuitem", { name: "Keyboard shortcuts" }).click();
  const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(dialog.getByText("Search")).toBeVisible();
  await expect(dialog.getByText("Settings")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.keyboard.press("ControlOrMeta+Comma");
  await expect(page).toHaveURL(/\/settings\/appearance$/);
});
