import { expect, type Page, test } from "@playwright/test";
import { browserOpened, changeSettings, fakeFinishesSignIn, fakeSays, freshAi, readSettings, savedTestKey, ticksPassed } from "./provider";

freshAi({ firstStart: true });

// Less motion skips the opening, so the tests never wait for it. The last test plays it.
test.use({ reducedMotion: "reduce" });

const KEY = "sk-ant-api03-browser-test-secret-part";

const ticks = (page: Page) => page.getByRole("list", { name: "Checks" }).getByRole("listitem");
const passedTicks = (page: Page) => page.getByRole("list", { name: "Checks" }).locator('[data-state="passed"]');
const claudeCode = (page: Page) => page.getByRole("radio", { name: "Claude Code", exact: true });
const withKey = (page: Page) => page.getByRole("button", { name: "Use an API key instead" });
const nextStep = (page: Page) => page.getByRole("group", { name: "Next step" });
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

/** Picks Claude Code and its API key way on the welcome page, and checks `key`. */
async function checkKey(page: Page, key: string) {
  await openAiStep(page);
  await claudeCode(page).click();
  await withKey(page).click();
  await page.getByLabel("Your API key").fill(key);
  await page.getByRole("button", { name: "Check key" }).click();
}

/** Opens the AI step while the fake is signed out: no AI is ready, so Claude Code shows its next step. */
async function signedOut(page: Page) {
  await fakeSays("signed-out");
  await openAiStep(page);
  await expect(claudeCode(page)).toBeChecked();
  const step = nextStep(page);
  await expect(step).toBeVisible();
  return step;
}

test("first start goes to the welcome page, which asks how teammates see you first", { tag: ["@welcome", "@home"] }, async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByRole("heading", { name: "Welcome to Kinemate" })).toBeVisible();
  await expect(profileStep(page)).toBeVisible();
  await expect(page.getByLabel("Display name")).toHaveValue("Engineer A");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(profileStep(page)).toBeHidden();
  // The AI step picks the AI that works and tests it at once.
  await expect(claudeCode(page)).toBeChecked();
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

test("the AI step shows every AI as a tab, picks the one that works, and one that isn't installed says how to get it", { tag: ["@welcome"] }, async ({ page }) => {
  await openAiStep(page);
  await expect(page.getByRole("radiogroup", { name: "AI provider" }).getByRole("radio")).toHaveText(["Claude Code", "Codex", "Antigravity", "Gemini CLI", "OpenCode"]);
  await expect(claudeCode(page)).toBeChecked();
  await page.getByRole("radio", { name: "Codex", exact: true }).click();
  const step = nextStep(page);
  await expect(step).toContainText("Kinemate can't find Codex on this computer.");
  // The command waits behind a button, so the step stays short.
  await expect(step.getByText("npm install -g @openai/codex")).toBeHidden();
  await step.getByRole("button", { name: "How to install" }).click();
  await expect(step.getByText("npm install -g @openai/codex")).toBeVisible();
  await expect(step.getByRole("button", { name: "Check again" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  expect((await readSettings()).provider).toBeNull();
});

test("Claude Code mode shows three ticks and lands home", { tag: ["@welcome"] }, async ({ page }) => {
  await openAiStep(page);
  await claudeCode(page).click();
  // Once they all pass, the ticks fold into one line with how the test question went. It opens them again.
  await expect(ticksPassed(page)).toContainText("Answered in");
  await expect(ticksPassed(page)).toContainText("US $0.0001");
  await expect(page.getByRole("list", { name: "Checks" })).toHaveCount(0);
  await ticksPassed(page).click();
  await expect(passedTicks(page)).toHaveCount(3);
  await expect(ticks(page).filter({ hasText: "Claude Code is installed" })).toContainText("Claude Code 2.1.337");
  await expect(ticks(page).filter({ hasText: "You are signed in" })).toContainText("Claude subscription");
  await expect(ticks(page).filter({ hasText: "Test question answered" })).toContainText("US $0.0001");
  // Picking only tests it: nothing is saved yet, so you can still use a key instead.
  expect((await readSettings()).provider).toBeNull();
  await expect(withKey(page)).toBeVisible();

  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Workspaces", exact: true })).toBeVisible();
  expect(await readSettings()).toMatchObject({ provider: { kind: "claude-code" }, welcomed: true });
});

test("a signed-out Claude Code shows its next step, and Check again runs the ticks", { tag: ["@welcome"] }, async ({ page }) => {
  const signedIn = await signedOut(page);
  await expect(signedIn).toContainText("you are not signed in");
  await expect(signedIn.getByText("claude auth login")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  expect((await readSettings()).provider).toBeNull();

  await fakeSays("ok");
  await signedIn.getByRole("button", { name: "Check again" }).click();
  await expect(ticksPassed(page)).toBeVisible();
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
  await expect(ticksPassed(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled();
});

test("Cancel stops the sign-in and offers Sign in again", { tag: ["@welcome"] }, async ({ page }) => {
  const signedIn = await signedOut(page);
  await signedIn.getByRole("button", { name: "Sign in" }).click();
  await signedIn.getByRole("button", { name: "Cancel" }).click();
  await expect(signedIn.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(signedIn.getByRole("status")).toHaveCount(0);
  await expect(signedIn.getByText("claude auth login")).toBeVisible();
});

test("an API key that isn't one is caught before anything is sent", { tag: ["@welcome"] }, async ({ page }) => {
  // Picking Claude Code checks its sign-in. Nothing must go out for the key.
  const asked: string[] = [];
  page.on("request", (request) => void (request.url().includes("/api/provider/check") && asked.push(request.postData() ?? "")));
  await checkKey(page, "not-a-key");
  await expect(page.getByRole("alert").filter({ hasText: "It starts with sk-ant-." })).toBeVisible();
  await expect(page.getByLabel("Your API key")).toHaveAttribute("aria-invalid", "true");
  expect(asked.filter((body) => body.includes("api-key") || body.includes("not-a-key"))).toEqual([]);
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
  await expect(ticksPassed(page)).toBeVisible();
  // The key is kept, but the AI is chosen only with Continue.
  expect(await savedTestKey()).toBe(KEY);
  expect((await readSettings()).provider).toBeNull();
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
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", { name: "Codex", exact: true })).toBeChecked();
  await page.keyboard.press("ArrowUp");
  await expect(claudeCode(page)).toBeChecked();
  await expect(ticksPassed(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(ticksPassed(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(withKey(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Your API key")).toBeFocused();
  await page.keyboard.type(KEY);
  await page.keyboard.press("Enter");
  await expect(ticksPassed(page)).toBeVisible();

  const next = page.getByRole("button", { name: "Continue" });
  for (let i = 0; i < 10 && !(await next.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);
  // Claude Code passed first, but the key you switched to is what you use.
  expect((await readSettings()).provider).toEqual({ kind: "api-key" });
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

test("Back waits while Continue saves the AI, and comes back when the save fails", { tag: ["@welcome"] }, async ({ page }) => {
  // Made before the route, so letting the save fail works whether or not it has reached the route yet.
  let fail!: () => void;
  const failing = new Promise<void>((resolve) => (fail = resolve));
  await page.route("**/api/provider", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await failing;
    await route.fulfill({ status: 500, json: { error: { code: "TEST", message: "The disk is full." } } });
  });
  await openAiStep(page);
  await claudeCode(page).click();
  await expect(ticksPassed(page)).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("button", { name: "Back" })).toBeDisabled();
  fail();
  await expect(page.getByText("The disk is full.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Back" })).toBeEnabled();
  expect((await readSettings()).provider).toBeNull();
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
