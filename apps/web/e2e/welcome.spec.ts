import { expect, type Page, test } from "@playwright/test";
import { browserOpened, changeSettings, fakeFinishesSignIn, fakeSays, freshAi, readSettings, savedTestKey } from "./provider";

freshAi({ firstStart: true });

// Less motion skips the opening, so the tests never wait for it. The last test plays it.
test.use({ reducedMotion: "reduce" });

const KEY = "sk-ant-api03-browser-test-secret-part";

const ticks = (page: Page) => page.getByRole("list", { name: "Checks" }).getByRole("listitem");
const passedTicks = (page: Page) => page.getByRole("list", { name: "Checks" }).locator('[data-state="passed"]');
const claudeCode = (page: Page) => page.getByRole("radio", { name: "Use Claude Code" });
const apiKey = (page: Page) => page.getByRole("radio", { name: "Use an API key" });
const face = (page: Page) => page.getByRole("img", { name: "Your picture" });
const profileStep = (page: Page) => page.getByRole("region", { name: "How teammates see you" });

// The profile tests save a name. Later tests and files start without one.
test.afterEach(() => changeSettings({ profile: undefined }));

/** Opens the welcome page and skips the profile step, to reach the AI step. */
async function openAiStep(page: Page) {
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Skip" }).click();
  // The profile step fades out as the AI step comes in, so wait until only the AI step is left.
  await expect(profileStep(page)).toBeHidden();
}

/** Chooses the API key way on the welcome page, and checks `key`. */
async function checkKey(page: Page, key: string) {
  await openAiStep(page);
  await apiKey(page).click();
  await page.getByLabel("Your API key").fill(key);
  await page.getByRole("button", { name: "Check key" }).click();
}

/** Chooses Claude Code while the fake is signed out, and gives the failed "You are signed in" tick. */
async function signedOut(page: Page) {
  await fakeSays("signed-out");
  await openAiStep(page);
  await claudeCode(page).click();
  const signedIn = ticks(page).filter({ hasText: "You are signed in" });
  await expect(signedIn).toHaveAttribute("data-state", "failed");
  return signedIn;
}

test("first start goes to the welcome page, which asks how teammates see you first", { tag: ["@welcome", "@home"] }, async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByRole("heading", { name: "Welcome to Kinemate" })).toBeVisible();
  await expect(profileStep(page)).toBeVisible();
  await expect(page.getByLabel("Display name")).toHaveValue("Engineer A");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(profileStep(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  expect((await readSettings()).profile).toBeUndefined();
});

test("Shuffle draws a new face, and Continue saves the name and picture, then asks about the AI", { tag: ["@welcome"] }, async ({ page }) => {
  await page.goto("/welcome");
  const before = await face(page).getAttribute("src");
  await page.getByRole("button", { name: "Shuffle" }).click();
  // The old face fades out as the new one comes in, so wait until only the new one is left.
  await expect.poll(async () => (await face(page).evaluateAll((faces) => faces.map((img) => img.getAttribute("src")))).map((src) => src === before)).toEqual([false]);
  await page.getByRole("radio", { name: "Lilac" }).click();
  await page.getByLabel("Display name").fill("Ana Lim");
  await page.getByRole("button", { name: "Continue" }).click();

  await expect(profileStep(page)).toBeHidden();
  await expect(claudeCode(page)).toBeVisible();
  expect((await readSettings()).profile).toEqual({ name: "Ana Lim", picture: { seed: expect.any(String), colour: 6 } });
});

test("Continue with nothing changed saves no name and no picture, so files keep following your user name", { tag: ["@welcome"] }, async ({ page }) => {
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(claudeCode(page)).toBeVisible();
  expect((await readSettings()).profile).toEqual({});
});

test("Claude Code mode shows three ticks and lands home", { tag: ["@welcome"] }, async ({ page }) => {
  await openAiStep(page);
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

test("a signed-out Claude Code shows the fix, and Try again works", { tag: ["@welcome"] }, async ({ page }) => {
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

test("Sign in opens the browser, waits, and goes on by itself once you are signed in", { tag: ["@welcome"] }, async ({ page }) => {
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

test("Cancel stops the sign-in and offers Sign in again", { tag: ["@welcome"] }, async ({ page }) => {
  const signedIn = await signedOut(page);
  await signedIn.getByRole("button", { name: "Sign in" }).click();
  await signedIn.getByRole("button", { name: "Cancel" }).click();
  await expect(signedIn.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(signedIn.getByRole("status")).toHaveCount(0);
  await expect(signedIn).toHaveAttribute("data-state", "failed");
  await expect(signedIn.getByText("claude auth login")).toBeVisible();
});

test("an API key that isn't one is caught before anything is sent", { tag: ["@welcome"] }, async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => void (request.url().includes("/api/provider/check") && asked.push(request.url())));
  await checkKey(page, "not-a-key");
  await expect(page.getByRole("alert").filter({ hasText: "It starts with sk-ant-." })).toBeVisible();
  await expect(page.getByLabel("Your API key")).toHaveAttribute("aria-invalid", "true");
  expect(asked).toEqual([]);
});

test("a rejected API key is never saved", { tag: ["@welcome"] }, async ({ page }) => {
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

test("a working API key goes only to the keychain, never to settings.json or the page", { tag: ["@welcome"] }, async ({ page }) => {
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

test("Set up later goes home, and the welcome page doesn't come back", { tag: ["@welcome", "@home"] }, async ({ page }) => {
  await openAiStep(page);
  await page.getByRole("button", { name: "Set up later" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Workspaces", exact: true })).toBeVisible();
  expect(await readSettings()).toMatchObject({ provider: null, welcomed: true });
});

test("the welcome page works with the keyboard only", { tag: ["@welcome"] }, async ({ page }) => {
  await page.goto("/welcome");
  const skip = page.getByRole("button", { name: "Skip" });
  for (let i = 0; i < 20 && !(await skip.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Enter");
  await expect(profileStep(page)).toBeHidden();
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

test("Back returns to your profile with what you chose, and the step count follows", { tag: ["@welcome"] }, async ({ page }) => {
  await page.goto("/welcome");
  await expect(page.getByText("Step 1 of 2")).toBeVisible();
  await page.getByLabel("Display name").fill("Ana Lim");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(profileStep(page)).toBeHidden();
  await expect(page.getByText("Step 2 of 2")).toBeVisible();
  await expect(claudeCode(page)).toBeVisible();

  await page.getByRole("button", { name: "Back" }).click();
  await expect(claudeCode(page)).toBeHidden();
  await expect(page.getByText("Step 1 of 2")).toBeVisible();
  await expect(page.getByLabel("Display name")).toHaveValue("Ana Lim");
  await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
});

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the brand moment plays in the middle first, then the heading and the card come in", { tag: ["@welcome"] }, async ({ page }) => {
    await page.goto("/welcome", { waitUntil: "domcontentloaded" });
    const heading = page.getByRole("heading", { name: "Welcome to Kinemate" });
    const opacity = () => heading.evaluate((el) => getComputedStyle(el.parentElement!).opacity);
    // The mark and the word play for about 4 s, and the mark glides for 0.7 s before the heading fades in.
    expect(Number(await opacity())).toBeLessThan(1);
    await expect.poll(opacity, { timeout: 8_000 }).toBe("1");
    await expect(profileStep(page)).toBeVisible();
  });
});
