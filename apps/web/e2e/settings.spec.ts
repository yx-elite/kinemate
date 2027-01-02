import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { secondHelper, secondVersion } from "../playwright.config";
import { BOTH_SIDES } from "./helpers";
import { changeSettings, readSettings, settingsFile } from "./provider";

test.afterEach(async ({ request, baseURL }) => {
  await request.post("/api/settings", { data: { theme: "system", seeThrough: true, panels: BOTH_SIDES, textSize: "small", askBeforeChange: true }, headers: { origin: baseURL! } });
});

test("the chosen theme is still there after a reload", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto("/settings/appearance");
  const saved = page.waitForResponse((r) => r.url().endsWith("/api/settings") && r.request().method() === "POST");
  await page.getByText("Dark", { exact: true }).click();
  expect((await saved).ok()).toBe(true);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
});

test("Transparency can be turned off, and stays off after a reload and a theme change", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto("/settings/appearance");
  const html = page.locator("html");
  const seeThrough = page.getByRole("switch", { name: "Transparency" });
  await expect(seeThrough).toBeChecked();
  await expect(html).not.toHaveAttribute("data-solid");
  await seeThrough.click();
  await expect(html).toHaveAttribute("data-solid", "");
  await expect.poll(async () => (await readSettings()).seeThrough).toBe(false);

  // Changing the theme sends only the theme: Transparency stays as it was.
  await page.getByText("Dark", { exact: true }).click();
  await expect.poll(async () => (await readSettings()).theme).toBe("dark");
  await page.reload();
  await expect(html).toHaveAttribute("data-solid", "");
  await expect(seeThrough).not.toBeChecked();
});

test("the panels' ready-made layouts and the text size are kept on this computer", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto("/settings/appearance");
  const layouts = page.getByRole("radiogroup", { name: "Panels" });
  await expect(layouts.getByRole("radio", { name: "Both sides" })).toBeChecked();
  await layouts.getByRole("radio", { name: "Floating" }).click();
  await page.getByRole("radiogroup", { name: "Text size" }).getByRole("radio", { name: "Larger" }).click();
  await expect.poll(async () => (await readSettings()).textSize).toBe("larger");
  await page.reload();
  await expect(layouts.getByRole("radio", { name: "Floating" })).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-text", "larger");
});

test("after the browser's Back a setting shows as it is saved, and never as it was before", { tag: ["@settings"] }, async ({ page }) => {
  const asks = page.getByRole("switch", { name: "Ask before Kinora changes the motion" });
  await page.goto("/settings/ai");
  await expect(asks).toBeChecked();
  await asks.click();
  await expect.poll(async () => (await readSettings()).askBeforeChange).toBe(false);
  await page.getByRole("link", { name: "Usage", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Usage", exact: true })).toBeVisible();

  // While the helper is slow to answer, the page you left stays: an old page is never there to change.
  let answer = () => {};
  const slow = new Promise<void>((done) => (answer = done));
  await page.route(/[?&]_rsc=/, async (route) => {
    await slow;
    await route.continue();
  });
  await page.goBack();
  await expect(page).toHaveURL(/\/settings\/ai$/);
  await expect(asks).toHaveCount(0);
  answer();
  await expect(asks).not.toBeChecked();
});

test("the theme can be changed with the keyboard only", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto("/settings/appearance");
  const system = page.getByRole("radio", { name: "Same as system" });
  for (let i = 0; i < 20 && !(await system.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(system).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("your menu and the panel lead to Settings and back home", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Your profile and settings" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings\/appearance$/);
  await expect(page.getByRole("heading", { name: "Appearance" })).toBeVisible();

  await page.getByRole("link", { name: "About" }).click();
  await expect(page.getByText("Apache 2.0")).toBeVisible();
  // This helper runs from the code, which may be of no release, so the link leads to all of them.
  await expect(page.getByRole("link", { name: "What’s new" })).toHaveAttribute("href", /\/releases$/);

  await page.getByRole("link", { name: "Workspace", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Workspaces", exact: true })).toBeVisible();
});

test("About shows the version of the installed app, and leads to what is new in it", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto(`${secondHelper}/settings/about`);
  await expect(page.getByRole("definition").filter({ hasText: secondVersion })).toBeVisible();
  await expect(page.getByRole("link", { name: "What’s new" })).toHaveAttribute("href", new RegExp(`/releases/tag/v${secondVersion}$`));
});

test("another website cannot change settings", { tag: ["@settings"] }, async ({ request }) => {
  const response = await request.post("/api/settings", { data: { theme: "dark" }, headers: { origin: "https://evil.example" } });
  expect(response.status()).toBe(403);
  expect((await response.json()).error.code).toBe("FORBIDDEN");

  const sandboxed = await request.post("/api/settings", { data: { theme: "dark" }, headers: { origin: "null" } });
  expect(sandboxed.status()).toBe(403);
});

test("a website that points its own name at this computer can't read or change settings", { tag: ["@settings"] }, async ({ request, baseURL }) => {
  const rebound = `rebound.example:${new URL(baseURL!).port}`;
  const read = await request.get("/api/skills", { headers: { host: rebound } });
  expect(read.status()).toBe(403);
  expect((await read.json()).error.code).toBe("FORBIDDEN");
  const change = await request.post("/api/settings", { data: { theme: "dark" }, headers: { host: rebound, origin: `http://${rebound}` } });
  expect(change.status()).toBe(403);
  expect((await request.get("/api/skills")).ok()).toBe(true);
});

test("a broken settings file is explained, not a crash", { tag: ["@settings"] }, async ({ page }) => {
  const before = await readFile(settingsFile, "utf8");
  await writeFile(settingsFile, "{ broken");
  try {
    await page.goto("/settings/appearance");
    const problem = page.getByRole("alert").filter({ hasText: "cannot read your settings file" });
    await expect(problem).toContainText("settings.json");
  } finally {
    await writeFile(settingsFile, before);
  }
});

test("a wrong setting is refused with the field named", { tag: ["@settings"] }, async ({ request, baseURL }) => {
  const response = await request.post("/api/settings", { data: { theme: "purple" }, headers: { origin: baseURL! } });
  expect(response.status()).toBe(400);
  expect((await response.json()).error.message).toContain("theme");
});

test("Settings › AI lists your skills, and deleting one asks first", { tag: ["@settings", "@chat"] }, async ({ page }) => {
  const savedAt = new Date().toISOString();
  await changeSettings({ skills: [{ name: "belts-run-right", hint: "The belts run right to left.", savedAt }, { name: "stoppers", hint: "Only the stoppers move.", savedAt }] });
  try {
    await page.goto("/settings/ai");
    const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Skills", exact: true }) });
    await expect(card).toContainText("/belts-run-right");
    await expect(card).toContainText("The belts run right to left.");

    await card.getByRole("button", { name: "Delete /belts-run-right" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete /belts-run-right?" });
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(card).toContainText("/belts-run-right");

    await card.getByRole("button", { name: "Delete /belts-run-right" }).click();
    await dialog.getByRole("button", { name: "Delete /belts-run-right" }).click();
    await expect(page.getByText("Skill deleted")).toBeVisible();
    await expect(card).not.toContainText("/belts-run-right");
    await expect(card).toContainText("/stoppers");
    expect((await readSettings()).skills.map((skill: { name: string }) => skill.name)).toEqual(["stoppers"]);

    await card.getByRole("button", { name: "Delete /stoppers" }).click();
    await page.getByRole("dialog", { name: "Delete /stoppers?" }).getByRole("button", { name: "Delete /stoppers" }).click();
    await expect(card).toContainText("No skills yet");
  } finally {
    await changeSettings({ skills: [] });
  }
});
