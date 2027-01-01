import { existsSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { fakeHeard } from "../playwright.config";
import { freshLine } from "./helpers";
import { conveyorTruth, makeConveyor } from "./machines";
import { card, hintBox, openMotion, proposal, script, sendButton, type Step, steps, stopLeftRun, truthGroup } from "./motion-page";
import { changeSettings, fakeSays } from "./provider";

// The messages you write while Kinora works: the tray over the chat's box. What the helper does with them, and when, has its own
// tests (src/server/ai-runs-waiting.test.ts). These see what the page shows, and that its buttons, its grips and its keys reach the helper.

test.beforeAll(() => {
  if (!existsSync(conveyorTruth)) makeConveyor();
});
test.afterEach(({ page, baseURL }) => stopLeftRun(page, baseURL!, line.workspace.id).catch(() => undefined));
const line = freshLine("waiting", { perTest: true });

test.beforeEach(async () => {
  await fakeSays("ok");
  await changeSettings({ provider: { kind: "claude-code" } });
});
test.afterEach(() => changeSettings({ provider: null, voice: undefined }));

const WORKS: Step = { say: "First the stopper." };
/** Kinora goes on until somebody stops it. */
const ON_AND_ON: Step = { hang: true };

const tray = (chat: Locator) => chat.getByRole("region", { name: "Waiting messages" });
const rows = (chat: Locator) => tray(chat).getByRole("listitem");
/** What you said in the chat itself, one bubble each. */
const said = (chat: Locator) => chat.locator(".bubble");

/** A chat in which Kinora plays `played` and works. */
async function working(page: Page, ...played: Step[]) {
  await script([WORKS, ...played]);
  await openMotion(page, line.workspace.id);
  await hintBox(page).fill("The stoppers rise.");
  await sendButton(page).click();
  const chat = card(page);
  await expect(steps(chat)).toContainText("First the stopper.", { timeout: 20_000 });
  return chat;
}

/** The page after a reload, with its chat open. */
async function openAgain(page: Page) {
  await page.reload();
  await page.getByRole("navigation", { name: "Right panels" }).getByRole("button", { name: "Chat" }).click();
}

/** Writes messages while Kinora works, and sees each in the tray. */
async function write(chat: Locator, ...messages: string[]) {
  for (const message of messages) {
    await hintBox(chat).fill(message);
    await hintBox(chat).press("Enter");
    await expect(rows(chat).last()).toContainText(message);
  }
}

test("a message you send while Kinora works waits over the box, and goes into the chat once Kinora reads it with the next step", { tag: ["@chat"] }, async ({ page }) => {
  const [rod] = await truthGroup("stop1");
  const chat = await working(page, { writes: "submit_proposal", pieces: 8, every: 1000 }, { call: "part_info", args: { path: rod } }, ON_AND_ON);
  await write(chat, "Only the two at the infeed side.");
  await expect(tray(chat)).toContainText("Read at the next step");
  await expect(tray(chat).getByRole("button", { name: "Stop and send" })).toBeVisible();
  // One message has nothing to be put in order with, and its own arrow would do the same as the button.
  await expect(tray(chat).getByRole("button", { name: /^Move/ })).toBeHidden();
  await expect(tray(chat).getByRole("button", { name: "Send this message" })).toHaveCount(0);
  await expect(said(chat)).toHaveCount(1);
  await expect(hintBox(chat)).toHaveValue("");
  await expect(hintBox(chat)).toBeFocused();

  await expect(said(chat)).toHaveCount(2, { timeout: 20_000 });
  await expect(said(chat).last()).toHaveText("Only the two at the infeed side.");
  await expect(tray(chat)).toHaveCount(0);
  // The same work goes on, and nothing of the flight stays on the page.
  await expect(chat.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await expect(page.locator("body > .bubble")).toHaveCount(0);
  await openAgain(page);
  await expect(said(chat)).toHaveText(["The stoppers rise.", "Only the two at the infeed side."]);
});

test("waiting messages are put in order by the grip and the arrow keys, changed and taken out, one goes before the others, and after Stop they wait for you", { tag: ["@chat"] }, async ({ page }) => {
  const chat = await working(page, ON_AND_ON);
  await write(chat, "One.", "Two.", "Three.");
  await expect(tray(chat).getByRole("button", { name: "Send all" })).toBeVisible();

  // By the mouse: the first one goes to the end.
  const grip = rows(chat).first().getByRole("button", { name: /^Move/ });
  // Waits until the rows rest: they glide to their places.
  await grip.hover();
  const from = (await grip.boundingBox())!;
  const last = (await rows(chat).last().boundingBox())!;
  await page.mouse.down();
  // As slowly as a hand: a row makes room first, and only then is the one after it next.
  for (let y = from.y + 8; y < last.y + last.height; y += 4) {
    await page.mouse.move(from.x + 8, y);
    await page.waitForTimeout(30);
  }
  await expect(rows(chat)).toContainText(["Two.", "Three.", "One."]);
  await page.mouse.up();
  await expect(chat.locator(".wait-lifted")).toHaveCount(0);
  // By the keys.
  await rows(chat).filter({ hasText: "One." }).getByRole("button", { name: /^Move/ }).press("ArrowUp");
  await expect(rows(chat)).toContainText(["Two.", "One.", "Three."]);

  await rows(chat).nth(1).getByRole("button", { name: "Edit message" }).click();
  await expect(tray(chat)).toContainText("Kinora waits for your edit");
  const words = tray(chat).getByRole("textbox", { name: "Edit message" });
  await expect(words).toBeFocused();
  await words.fill("One, but slower.");
  await words.press("Enter");
  await expect(rows(chat)).toContainText(["Two.", "One, but slower.", "Three."]);
  await rows(chat).nth(1).getByRole("button", { name: "Edit message" }).click();
  await words.fill("Never mind.");
  await words.press("Escape");
  await expect(rows(chat)).toContainText(["Two.", "One, but slower.", "Three."]);
  await rows(chat).first().getByRole("button", { name: "Remove message" }).click();
  await expect(rows(chat)).toContainText(["One, but slower.", "Three."]);

  // One alone: the work stops and a new turn starts with it, and the other goes on waiting.
  await script([{ say: "Slower it is." }, ON_AND_ON]);
  await rows(chat).first().getByRole("button", { name: "Send this message" }).click();
  await expect(steps(chat)).toContainText("Slower it is.", { timeout: 20_000 });
  await expect(said(chat)).toHaveText(["The stoppers rise.", "One, but slower."]);
  await expect(rows(chat)).toContainText(["Three."]);

  await chat.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(tray(chat)).toContainText("Not sent yet");
  // Also after a reload, as they are kept on disk.
  await openAgain(page);
  await expect(tray(chat)).toContainText("Not sent yet");
  await script([{ say: "Now the third." }]);
  await tray(chat).getByRole("button", { name: "Send", exact: true }).click();
  await expect(steps(chat)).toContainText("Now the third.", { timeout: 20_000 });
  await expect(said(chat).last()).toHaveText("Three.");
  await expect(tray(chat)).toHaveCount(0);
});

test("Ctrl or ⌘ with Enter stops Kinora and sends at once", { tag: ["@chat"] }, async ({ page }) => {
  const chat = await working(page, ON_AND_ON);
  await script([{ say: "Right away." }]);
  await hintBox(chat).fill("Stop, the other belt.");
  await hintBox(chat).press("ControlOrMeta+Enter");
  await expect(steps(chat)).toContainText("Right away.", { timeout: 20_000 });
  await expect(said(chat)).toHaveText(["The stoppers rise.", "Stop, the other belt."]);
  await expect(tray(chat)).toHaveCount(0);
});

test("while Kinora asks, a message waits for your answer, and Skip and send lets it go instead", { tag: ["@chat"] }, async ({ page }) => {
  const chat = await working(page, { call: "ask_engineer", args: { question: "Does it rise?", options: ["Yes", "No"] } }, ON_AND_ON);
  await expect(chat.getByRole("region", { name: "Kinora asks" })).toBeVisible({ timeout: 20_000 });
  await write(chat, "Look at the drawing.");
  await expect(tray(chat)).toContainText("Read after your answer");
  await tray(chat).getByRole("button", { name: "Skip and send" }).click();
  await expect(said(chat)).toHaveText(["The stoppers rise.", "Look at the drawing."]);
  await expect(tray(chat)).toHaveCount(0);
  await expect(chat.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
});

test("a message that needs its own turn stops Kinora while she asks, and its button says so", { tag: ["@chat"] }, async ({ page }) => {
  const chat = await working(page, { call: "ask_engineer", args: { question: "Does it rise?", options: ["Yes", "No"] } }, ON_AND_ON);
  await expect(chat.getByRole("region", { name: "Kinora asks" })).toBeVisible({ timeout: 20_000 });
  await hintBox(chat).fill("/find The belts run left.");
  await hintBox(chat).press("Enter");
  await expect(rows(chat)).toContainText(["Detect motion: The belts run left."]);
  await expect(tray(chat)).toContainText("Sent when Kinora is done");
  await expect(tray(chat).getByRole("button", { name: "Stop and send" })).toBeVisible();
  await expect(tray(chat).getByRole("button", { name: "Skip and send" })).toHaveCount(0);
  await write(chat, "Look at the drawing.");
  await rows(chat).first().getByRole("button", { name: "Send this message" }).hover();
  await expect(page.getByText("Stops Kinora, then sends this message first")).toBeVisible();

  await script([{ say: "Looking for the belts." }, ON_AND_ON]);
  await rows(chat).first().getByRole("button", { name: "Send this message" }).click();
  await expect(steps(chat)).toContainText("Looking for the belts.", { timeout: 20_000 });
  await expect(said(chat)).toHaveCount(2);
  await expect(rows(chat)).toContainText(["Look at the drawing."]);
});

test("while a change of Kinora's waits for you, Reject and send refuses it and gives Kinora your message", { tag: ["@chat", "@motion"] }, async ({ page }) => {
  const chat = await working(page, { call: "submit_proposal", args: { proposal: await proposal() } });
  await page.getByRole("region", { name: "Timeline" }).getByRole("button", { name: "Accept all" }).click({ timeout: 30_000 });
  await script([{ call: "change_steps", args: { changes: [{ step: "lift", time: 2, why: "The cylinder is slow." }] } }, ON_AND_ON]);
  await hintBox(chat).fill("Make the lift slower.");
  await hintBox(chat).press("Enter");
  const change = chat.getByRole("region", { name: "Kinora asks to change the motion" });
  await expect(change.getByRole("button", { name: "Reject" })).toBeVisible({ timeout: 20_000 });
  await write(chat, "Not 2 s, 1 s.");
  await expect(tray(chat)).toContainText("Read after you decide");
  await tray(chat).getByRole("button", { name: "Reject and send" }).click();
  await expect(said(chat).last()).toHaveText("Not 2 s, 1 s.");
  await expect(change.getByRole("button", { name: "Reject" })).toHaveCount(0);
  await expect(tray(chat)).toHaveCount(0);
});

test("you can speak into a message you edit: the keys write into it, and Cancel leaves it as it was", { tag: ["@chat"] }, async ({ page }) => {
  await changeSettings({ voice: { model: "compatible", service: { baseUrl: "https://speech.example/v1", model: "stand-in" } } });
  const chat = await working(page, ON_AND_ON);
  await write(chat, "Wait.");
  await rows(chat).first().getByRole("button", { name: "Edit message" }).click();
  const words = tray(chat).getByRole("textbox", { name: "Edit message" });
  const recording = tray(chat).getByRole("group", { name: "Recording" });
  // The keys work once the box knows the speech settings.
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+e");
    await expect(recording).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(words).toHaveValue(/^Wait\. The two belts/);
  await recording.getByRole("button", { name: "Use recording" }).click();
  await expect(words).toHaveValue(`Wait. ${fakeHeard}`);
  await expect(hintBox(chat)).toHaveValue("");
  await tray(chat).getByRole("button", { name: "Cancel" }).click();
  await expect(rows(chat)).toContainText(["Wait."]);
  await expect(rows(chat).first()).not.toContainText("belts");
  // The box has the keys again.
  await page.keyboard.press("ControlOrMeta+e");
  await expect(hintBox(chat)).toHaveValue(/^The two belts/);
});

test("the new words of a waiting message stay when a phone is turned, and Save still changes it", { tag: ["@chat"] }, async ({ page }) => {
  await working(page, ON_AND_ON);
  await write(card(page), "Wait.");
  await rows(card(page)).first().getByRole("button", { name: "Edit message" }).click();
  const words = page.getByRole("textbox", { name: "Edit message" });
  await words.fill("Wait for the pallet");
  // Upright the chat is a drawer, and across it is a panel.
  const drawer = page.getByRole("dialog", { name: "Chat" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(words).toHaveValue("Wait for the pallet");
  await words.pressSequentially(" first.");
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(drawer).toBeHidden();
  await expect(words).toHaveValue("Wait for the pallet first.");
  await tray(card(page)).getByRole("button", { name: "Save" }).click();
  await expect(rows(card(page))).toContainText(["Wait for the pallet first."]);
});

test("with the chat shut the dock says how many messages wait, and the chat still shows them", { tag: ["@chat", "@motion"] }, async ({ page }) => {
  const chat = await working(page, ON_AND_ON);
  await write(chat, "One.", "Two.");
  await chat.getByRole("button", { name: "Close chat" }).click();
  await expect(page.getByText("2 messages waiting")).toBeVisible();
  await page.reload();
  await expect(page.getByText("2 messages waiting")).toBeVisible();
});
