import { expect, type Page, test } from "@playwright/test";
import { browserOpened, fakeFinishesSignIn, fakeSays, freshAi, readSettings, savedTestKey } from "./provider";

freshAi({ firstStart: true });

const KEY = "sk-ant-api03-browser-test-secret-part";

const ticks = (page: Page) => page.getByRole("list", { name: "Checks" }).getByRole("listitem");
const passedTicks = (page: Page) => page.getByRole("list", { name: "Checks" }).locator('[data-state="passed"]');
const claudeCode = (page: Page) => page.getByRole("radio", { name: "Use Claude Code" });
const apiKey = (page: Page) => page.getByRole("radio", { name: "Use an API key" });

/** Chooses the API key way on the welcome page, and checks `key`. */
async function checkKey(page: Page, key: string) {
  await page.goto("/welcome");
  await apiKey(page).click();
  await page.getByLabel("Your API key").fill(key);
  await page.getByRole("button", { name: "Check key" }).click();
}

/** Chooses Claude Code while the fake is signed out, and gives the failed "You are signed in" tick. */
async function signedOut(page: Page) {
  await fakeSays("signed-out");
  await page.goto("/welcome");
  await claudeCode(page).click();
  const signedIn = ticks(page).filter({ hasText: "You are signed in" });
  await expect(signedIn).toHaveAttribute("data-state", "failed");
  return signedIn;
}

test("first start goes to the welcome page", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByRole("heading", { name: "Welcome to Kinemate" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
});

test("Claude Code mode shows three ticks and lands home", async ({ page }) => {
  await page.goto("/welcome");
  await claudeCode(page).click();
  await expect(passedTicks(page)).toHaveCount(3);
  await expect(ticks(page).filter({ hasText: "Claude Code is installed" })).toContainText("Claude Code 2.1.337");
  await expect(ticks(page).filter({ hasText: "You are signed in" })).toContainText("Claude subscription");
  await expect(ticks(page).filter({ hasText: "Test question answered" })).toContainText("US $0.0001");

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Workspaces", exact: true })).toBeVisible();
  expect(await readSettings()).toMatchObject({ provider: { kind: "claude-code" }, welcomed: true });
});

test("a signed-out Claude Code shows the fix, and Try again works", async ({ page }) => {
  const signedIn = await signedOut(page);
  await expect(signedIn).toContainText("you are not signed in");
  await expect(signedIn.getByText("claude auth login")).toBeVisible();
  await expect(ticks(page).filter({ hasText: "Test question answered" })).toHaveAttribute("data-state", "waiting");
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  expect((await readSettings()).provider).toBeNull();

  await fakeSays("ok");
  await signedIn.getByRole("button", { name: "Try again" }).click();
  await expect(passedTicks(page)).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
});

test("Sign in opens the browser, waits, and goes on by itself once you are signed in", async ({ page }) => {
  const signedIn = await signedOut(page);
  const before = (await browserOpened()).length;
  await signedIn.getByRole("button", { name: "Sign in" }).click();
  await expect(signedIn.getByRole("status")).toHaveText("Finish signing in in your browser.");
  // Only the pages this sign-in opened: earlier tests may have opened some too.
  await expect.poll(async () => (await browserOpened()).slice(before)).toEqual([expect.stringMatching(/oauth\/authorize\?/)]);

  await fakeFinishesSignIn();
  await expect(passedTicks(page)).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
});

test("Cancel stops the sign-in and offers Sign in again", async ({ page }) => {
  const signedIn = await signedOut(page);
  await signedIn.getByRole("button", { name: "Sign in" }).click();
  await signedIn.getByRole("button", { name: "Cancel" }).click();
  await expect(signedIn.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(signedIn.getByRole("status")).toHaveCount(0);
  await expect(signedIn).toHaveAttribute("data-state", "failed");
  await expect(signedIn.getByText("claude auth login")).toBeVisible();
});

test("an API key that isn't one is caught before anything is sent", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => void (request.url().includes("/api/provider/check") && asked.push(request.url())));
  await checkKey(page, "not-a-key");
  await expect(page.getByRole("alert").filter({ hasText: "It starts with sk-ant-." })).toBeVisible();
  await expect(page.getByLabel("Your API key")).toHaveAttribute("aria-invalid", "true");
  expect(asked).toEqual([]);
});

test("a rejected API key is never saved", async ({ page }) => {
  await fakeSays("key-rejected");
  await checkKey(page, KEY);

  const works = ticks(page).filter({ hasText: "The key works" });
  await expect(works).toHaveAttribute("data-state", "failed");
  await expect(works).toContainText("This key was rejected.");
  await expect(works.getByRole("link", { name: /Get a new key/ })).toBeVisible();
  await expect(ticks(page).filter({ hasText: "saved in your keychain" })).toHaveAttribute("data-state", "waiting");

  expect(await savedTestKey()).toBeNull();
  const settings = await readSettings();
  expect(settings.provider).toBeNull();
  expect(JSON.stringify(settings)).not.toContain("secret-part");
});

test("a working API key goes only to the keychain, never to settings.json or the page", async ({ page }) => {
  const bodies: string[] = [];
  page.on("response", (response) => void response.text().then((text) => bodies.push(text), () => undefined));
  await checkKey(page, KEY);
  await expect(passedTicks(page)).toHaveCount(3);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/$/);

  expect(await savedTestKey()).toBe(KEY);
  const settings = await readSettings();
  expect(settings).toMatchObject({ provider: { kind: "api-key" }, welcomed: true });
  expect(JSON.stringify(settings)).not.toContain("secret-part");
  expect(bodies.length).toBeGreaterThan(3);
  expect(bodies.join("\n")).not.toContain("secret-part");
});

test("Set up later goes home, and the welcome page doesn't come back", async ({ page }) => {
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Set up later" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Workspaces", exact: true })).toBeVisible();
  expect(await readSettings()).toMatchObject({ provider: null, welcomed: true });
});

test("the welcome page works with the keyboard only", async ({ page }) => {
  await page.goto("/welcome");
  await page.keyboard.press("Tab");
  await expect(claudeCode(page)).toBeFocused();

  // The arrow keys move the choice, as in any group of radio buttons.
  await page.keyboard.press("ArrowRight");
  await expect(apiKey(page)).toBeChecked();
  await expect(page.getByLabel("Your API key")).toBeFocused();
  await page.keyboard.type(KEY);
  await page.keyboard.press("Enter");
  await expect(passedTicks(page)).toHaveCount(3);

  const next = page.getByRole("button", { name: "Continue" });
  for (let i = 0; i < 10 && !(await next.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);
});
