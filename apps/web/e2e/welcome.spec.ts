import { readdir } from "node:fs/promises";
import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { freshLine, heldAnswer } from "./helpers";
import { browserOpened, changeSettings, fakeFinishesSignIn, fakeSays, freshAi, readSettings, savedTestKey } from "./provider";

freshAi({ firstStart: true });

// Less motion skips the opening, so the tests never wait for it. The last test plays it.
test.use({ reducedMotion: "reduce" });

const KEY = "sk-ant-api03-browser-test-secret-part";

const claudeCode = (page: Page) => page.getByRole("radio", { name: "Claude Code", exact: true });
const withKey = (page: Page) => page.getByRole("button", { name: "Use an API key instead" });
const nextStep = (page: Page) => page.getByRole("group", { name: "Next step" });
const face = (page: Page) => page.getByRole("img", { name: "Your picture" });
const displayName = (page: Page) => page.getByRole("textbox", { name: "Display name" });
const goOn = (page: Page) => page.getByRole("button", { name: "Continue" });
const later = (page: Page) => page.getByRole("button", { name: "Set up later" });
const question = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
/** The line under the AI you picked, once it answered the test question. */
const works = (page: Page) => page.getByRole("status").filter({ hasText: "Ready" });

// The profile tests save a name. Later tests and files start without one.
test.afterEach(() => changeSettings({ profile: undefined }));

/** Opens the welcome page and skips the first step, to reach the AI step. */
async function openAiStep(page: Page) {
  await page.goto("/welcome");
  await page.getByRole("button", { name: "Skip" }).click();
  // The first step fades out as the AI step comes in, so wait until only the AI step is left.
  await expect(displayName(page)).toBeHidden();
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

/** Takes the API key way of a signed-out Claude Code, and checks `key`. The fake then answers with `says`. */
async function checkKey(page: Page, key: string, says = "ok") {
  await signedOut(page);
  await withKey(page).click();
  await fakeSays(says);
  await page.getByLabel("Your API key").fill(key);
  await page.getByRole("button", { name: "Check key" }).click();
}

test("first start goes to the welcome page, which asks for your name first", { tag: ["@welcome", "@home"] }, async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(question(page, "Set up your profile")).toBeVisible();
  await expect(displayName(page)).toHaveValue("Engineer A");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(displayName(page)).toBeHidden();
  // The AI step picks the AI that works and tests it at once.
  await expect(claudeCode(page)).toBeChecked();
  expect((await readSettings()).profile).toBeUndefined();
});

test("a click on the face draws a new one, and Continue saves the name and picture, then asks about the AI", { tag: ["@welcome"] }, async ({ page }) => {
  await page.goto("/welcome");
  const before = await face(page).getAttribute("src");
  await page.getByRole("button", { name: "Another picture" }).click();
  // The old face fades out as the new one comes in, so wait until only the new one is left.
  await expect.poll(async () => (await face(page).evaluateAll((faces) => faces.map((img) => img.getAttribute("src")))).map((src) => src === before)).toEqual([false]);
  await displayName(page).fill("Ana Lim");
  await displayName(page).press("Enter");

  await expect(displayName(page)).toBeHidden();
  await expect(claudeCode(page)).toBeVisible();
  expect((await readSettings()).profile).toEqual({ name: "Ana Lim", picture: { seed: expect.any(String), colour: expect.any(Number) } });
});

test("Continue with nothing changed saves no name and no picture, so files keep following your user name", { tag: ["@welcome"] }, async ({ page }) => {
  await page.goto("/welcome");
  await goOn(page).click();
  await expect(claudeCode(page)).toBeVisible();
  expect((await readSettings()).profile).toEqual({});
});

test("the AI step shows every AI, picks the one that works, and one that isn't installed says how to get it", { tag: ["@welcome"] }, async ({ page }) => {
  await openAiStep(page);
  const all = page.getByRole("radiogroup", { name: "AI provider" }).getByRole("radio");
  expect(await all.evaluateAll((radios) => radios.map((radio) => radio.getAttribute("aria-label")))).toEqual(["Claude Code", "Codex", "Antigravity", "Gemini CLI", "OpenCode"]);
  await expect(claudeCode(page)).toBeChecked();
  await page.getByRole("radio", { name: "Codex", exact: true }).click();
  const step = nextStep(page);
  await expect(step).toContainText("Kinemate can't find Codex on this computer.");
  // The command waits behind a button, so the step stays short.
  await expect(step.getByText("npm install -g @openai/codex")).toBeHidden();
  await step.getByRole("button", { name: "How to install" }).click();
  await expect(step.getByText("npm install -g @openai/codex")).toBeVisible();
  await expect(step.getByRole("button", { name: "Check again" })).toBeVisible();
  await expect(goOn(page)).toBeDisabled();
  expect((await readSettings()).provider).toBeNull();
});

test("an AI that works says Ready, Continue saves it, and Skip for now goes home", { tag: ["@welcome", "@home"] }, async ({ page }) => {
  await openAiStep(page);
  await expect(works(page)).toBeVisible();
  // An API key is offered only to an AI that needs something. The others can take one later, in Settings.
  await expect(withKey(page)).toHaveCount(0);
  // Picking only tests it: nothing is saved yet.
  expect((await readSettings()).provider).toBeNull();

  await goOn(page).click();
  await expect(question(page, "Open your first machine")).toBeVisible();
  expect(await readSettings()).toMatchObject({ provider: { kind: "claude-code" }, welcomed: true });
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Workspaces", exact: true })).toBeVisible();
});

test("a signed-out Claude Code shows its next step, and Check again tests it", { tag: ["@welcome"] }, async ({ page }) => {
  const signedIn = await signedOut(page);
  await expect(signedIn).toContainText("you are not signed in");
  await expect(signedIn.getByText("claude auth login")).toBeVisible();
  await expect(goOn(page)).toBeDisabled();
  expect((await readSettings()).provider).toBeNull();

  await fakeSays("ok");
  await signedIn.getByRole("button", { name: "Check again" }).click();
  await expect(works(page)).toBeVisible();
  await expect(goOn(page)).toBeEnabled();
});

test("Sign in opens the browser, waits, and goes on by itself once you are signed in", { tag: ["@welcome"] }, async ({ page }) => {
  const signedIn = await signedOut(page);
  const before = (await browserOpened()).length;
  await signedIn.getByRole("button", { name: "Sign in" }).click();
  await expect(signedIn.getByRole("status")).toHaveText("Finish signing in in your browser.");
  // Only the pages this sign-in opened: earlier tests may have opened some too.
  await expect.poll(async () => (await browserOpened()).slice(before)).toEqual([expect.stringMatching(/oauth\/authorize\?/)]);

  await fakeFinishesSignIn();
  await expect(works(page)).toBeVisible();
  await expect(goOn(page)).toBeEnabled();
});

test("Cancel stops the sign-in and offers Sign in again", { tag: ["@welcome"] }, async ({ page }) => {
  const signedIn = await signedOut(page);
  await signedIn.getByRole("button", { name: "Sign in" }).click();
  await signedIn.getByRole("button", { name: "Cancel" }).click();
  await expect(signedIn.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(signedIn.getByRole("status")).toHaveCount(0);
  await expect(signedIn.getByText("claude auth login")).toBeVisible();
});

test("a test question that fails says why, alone, and Try again asks it again", { tag: ["@welcome"] }, async ({ page }) => {
  let failing = true;
  await page.route("**/api/provider/check", async (route) => {
    if (!failing || route.request().postDataJSON().step !== "test-question") return route.fallback();
    await route.fulfill({ json: { step: "test-question", ok: false, problem: "failed", message: "Claude Code did not answer.", fix: null } });
  });
  await openAiStep(page);
  await expect(nextStep(page)).toContainText("Claude Code did not answer.");
  await expect(goOn(page)).toBeDisabled();
  failing = false;
  await nextStep(page).getByRole("button", { name: "Try again" }).click();
  await expect(works(page)).toBeVisible();
  await expect(goOn(page)).toBeEnabled();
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
  await checkKey(page, KEY, "key-rejected");
  await expect(page.getByRole("alert").filter({ hasText: "This key was rejected." })).toBeVisible();
  await expect(page.getByRole("link", { name: /Get a new key/ })).toBeVisible();
  await expect(goOn(page)).toBeDisabled();

  expect(await savedTestKey()).toBeNull();
  const settings = await readSettings();
  expect(settings.provider).toBeNull();
  expect(JSON.stringify(settings)).not.toContain("secret-part");
});

test("a working API key goes only to the keychain, never to settings.json or the page", { tag: ["@welcome"] }, async ({ page }) => {
  const bodies: string[] = [];
  page.on("response", (response) => void response.text().then((text) => bodies.push(text), () => undefined));
  await checkKey(page, KEY);
  await expect(works(page)).toBeVisible();
  // The key is kept, but the AI is chosen only with Continue.
  expect(await savedTestKey()).toBe(KEY);
  expect((await readSettings()).provider).toBeNull();
  await goOn(page).click();
  await expect(question(page, "Open your first machine")).toBeVisible();

  expect(await savedTestKey()).toBe(KEY);
  const settings = await readSettings();
  expect(settings).toMatchObject({ provider: { kind: "api-key" }, welcomed: true });
  expect(JSON.stringify(settings)).not.toContain("secret-part");
  expect(bodies.length).toBeGreaterThan(3);
  expect(bodies.join("\n")).not.toContain("secret-part");
});

test("Set up later goes on without an AI, and the welcome page doesn't come back", { tag: ["@welcome", "@home"] }, async ({ page }) => {
  await openAiStep(page);
  // A double-click counts once: the next step's quiet ways stand in the same place.
  await later(page).dblclick();
  await expect(question(page, "Open your first machine")).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Workspaces", exact: true })).toBeVisible();
  expect(await readSettings()).toMatchObject({ provider: null, welcomed: true });
});

test("the welcome page works with the keyboard only", { tag: ["@welcome"] }, async ({ page }) => {
  await signedOut(page);
  await page.goto("/welcome");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Another picture" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(displayName(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(displayName(page)).toBeHidden();
  const tabTo = async (target: ReturnType<typeof withKey>) => {
    for (let i = 0; i < 12 && !(await target.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
  };
  await tabTo(claudeCode(page));

  // The arrow keys move the choice, as in any group of radio buttons.
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Codex", exact: true })).toBeChecked();
  await page.keyboard.press("ArrowLeft");
  await expect(claudeCode(page)).toBeChecked();
  await tabTo(withKey(page));
  await fakeSays("ok");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Your API key")).toBeFocused();
  await page.keyboard.type(KEY);
  await page.keyboard.press("Enter");
  await expect(works(page)).toBeVisible();
  await tabTo(goOn(page));
  await page.keyboard.press("Enter");
  await expect(question(page, "Open your first machine")).toBeVisible();
  expect((await readSettings()).provider).toEqual({ kind: "api-key" });
  await tabTo(page.getByRole("button", { name: "Skip for now" }));
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);
});

test("Back returns to your name as you typed it, and the bars follow", { tag: ["@welcome"] }, async ({ page }) => {
  await page.goto("/welcome");
  await expect(page.getByRole("img", { name: "Step 1 of 3" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Back" })).toHaveCount(0);
  await displayName(page).fill("Ana Lim");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(displayName(page)).toBeHidden();
  await expect(page.getByRole("img", { name: "Step 2 of 3" })).toBeVisible();

  await page.getByRole("button", { name: "Back" }).click();
  await expect(claudeCode(page)).toBeHidden();
  await expect(page.getByRole("img", { name: "Step 1 of 3" })).toBeVisible();
  await expect(displayName(page)).toHaveValue("Ana Lim");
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
  await expect(works(page)).toBeVisible();
  await goOn(page).click();
  await expect(page.getByRole("button", { name: "Back" })).toBeDisabled();
  // Another AI can't be picked either, so the AI saved is the one on screen.
  await expect(claudeCode(page)).toBeDisabled();
  fail();
  await expect(page.getByText("The disk is full.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Back" })).toBeEnabled();
  expect((await readSettings()).provider).toBeNull();
});

test.describe("the first machine", () => {
  const line = freshLine("welcome");
  const step = { name: "Line_4 palletizer.step", mimeType: "application/step", buffer: Buffer.from("ISO-10303-21;\r\nHEADER;\r\nENDSEC;\r\nDATA;\r\n") };
  const picker = (page: Page) => page.getByLabel("STEP file");
  const open = (page: Page) => page.getByRole("button", { name: "Open machine" });
  const workspaceName = (page: Page) => page.getByRole("textbox", { name: "Workspace" });

  test.beforeEach(async ({ page }) => {
    await changeSettings({ defaultFolder: line.parent });
    await openAiStep(page);
    await later(page).click();
    await expect(question(page, "Open your first machine")).toBeVisible();
  });
  test.afterEach(() => changeSettings({ defaultFolder: null }));

  test("a STEP file becomes a workspace with one module, which opens", { tag: ["@welcome", "@home", "@model"] }, async ({ page }) => {
    await expect(open(page)).toHaveCount(0);
    await picker(page).setInputFiles(step);
    // The name comes from the file, ready to change.
    await expect(question(page, "Name your workspace")).toBeVisible();
    await expect(workspaceName(page)).toHaveValue("Line 4 palletizer");
    await expect(workspaceName(page)).toBeFocused();
    await expect(page.getByText(`Saved in ${line.parent}`, { exact: true }).first()).toBeVisible();
    await workspaceName(page).fill("Line 4");
    await workspaceName(page).press("Enter");
    await expect(page).toHaveURL(/\/workspaces\/[^/]+\/modules\/[^/]+$/);
    await expect(page.getByRole("heading", { level: 1, name: "Line 4 palletizer", exact: true })).toBeVisible();
    await expect(page.getByRole("region", { name: "Source files" })).toContainText("Line_4 palletizer.step");
    expect(await readdir(line.parent)).toContain("Line 4.kinemate");
    expect(await readdir(path.join(line.parent, "Line 4.kinemate", "modules"))).toHaveLength(1);
  });

  test("another kind of file is refused, Back gives the file back, and a name that can't be a folder says why", { tag: ["@welcome"] }, async ({ page }) => {
    await picker(page).setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from("x") });
    await expect(page.getByRole("alert").filter({ hasText: ".step or .stp" })).toBeVisible();
    await picker(page).setInputFiles(step);
    await expect(open(page)).toBeEnabled();
    await workspaceName(page).fill("a/b");
    await expect(page.getByRole("alert").filter({ hasText: "/" })).toBeVisible();
    await expect(open(page)).toBeDisabled();
    await page.getByRole("button", { name: "Back" }).click();
    await expect(question(page, "Open your first machine")).toBeVisible();
    await expect(page.getByRole("img", { name: "Step 3 of 3" })).toBeVisible();
  });

  test("a file that didn't arrive can be sent again, into the same workspace", { tag: ["@welcome"] }, async ({ page }) => {
    let failing = true;
    await page.route("**/revisions**", (route) => (failing && route.request().method() === "POST" ? route.fulfill({ status: 500, json: { error: { code: "TEST", message: "The disk is full." } } }) : route.fallback()));
    await picker(page).setInputFiles(step);
    await open(page).click();
    await expect(page.getByText("The disk is full.")).toBeVisible();
    failing = false;
    await open(page).click();
    await expect(page).toHaveURL(/\/modules\/[^/]+$/);
    expect((await readdir(line.parent)).filter((name) => name.startsWith("Line 4 palletizer"))).toEqual(["Line 4 palletizer.kinemate"]);
  });

  test("Cancel while the workspace is still being made sends nothing more, and gives the file back", { tag: ["@welcome"] }, async ({ page }) => {
    const sent: string[] = [];
    page.on("request", (asked) => void (asked.method() === "POST" && asked.url().includes("/modules") && sent.push(asked.url())));
    const making = await heldAnswer(page, "**/api/workspaces");
    await picker(page).setInputFiles(step);
    await open(page).click();
    await making.asked;
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(question(page, "Open your first machine")).toBeVisible();
    making.answer();
    // A file can be opened again only once the work before it has ended.
    await picker(page).setInputFiles(step);
    await expect(open(page)).toBeEnabled();
    expect(sent).toEqual([]);
    await expect(page).toHaveURL("/welcome");
  });

  test("a colleague's folder opens from here too", { tag: ["@welcome", "@home"] }, async ({ page }) => {
    await page.getByRole("button", { name: "Open a shared folder" }).click();
    await expect(page.getByRole("dialog", { name: "Open a workspace" })).toBeVisible();
    await page.getByRole("dialog").getByText(path.basename(line.workspace.path, ".kinemate"), { exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Open workspace" }).click();
    await expect(page).toHaveURL(new RegExp(`/workspaces/${line.workspace.id}$`));
  });
});

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the brand moment plays in the middle first, and a key goes on to the first question at once", { tag: ["@welcome"] }, async ({ page }) => {
    await page.goto("/welcome", { waitUntil: "domcontentloaded" });
    const panel = () => page.locator(".welcome-panel").evaluate((element) => getComputedStyle(element).opacity);
    // The mark and the word play for about 4 s, and the mark glides for 0.7 s before the panel comes in.
    expect(await panel()).toBe("0");
    // The page hears a key once it has woken up. The word takes far longer than this to finish by itself.
    await expect.poll(async () => (await page.keyboard.press("Shift"), panel()), { timeout: 8_000 }).toBe("1");
    await expect(displayName(page)).toBeVisible();
  });
});
