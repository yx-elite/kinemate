import { expect, test } from "@playwright/test";
import { changeSettings, readSettings } from "./provider";

// Settings › Voice. No test downloads a model: downloads are tested in packages/speech.

test.afterEach(async ({ request, baseURL }) => {
  // Its key is in the test keychain, not in the settings.
  await request.delete("/api/speech/cloud/compatible", { headers: { origin: baseURL! } });
  await changeSettings({ voice: undefined });
});

test("Settings › Voice lists the speech models, shows the cloud services, and saves the mode", { tag: ["@settings"] }, async ({ page }) => {
  await page.goto("/settings/voice");
  await expect(page.getByRole("heading", { name: "Voice", exact: true }).first()).toBeVisible();

  const local = page.getByRole("table", { name: "Speech models on this computer" });
  // A header row and seven models, each with its own Download button.
  await expect(local.getByRole("row")).toHaveCount(8);
  await expect(local.getByRole("button", { name: /^Download / })).toHaveCount(7);
  await expect(local.getByRole("row", { name: /Whisper Tiny/ })).toContainText("46 MB");

  await page.getByRole("radio", { name: "Cloud" }).click();
  const cloud = page.getByRole("table", { name: "Speech services in the cloud" });
  await expect(cloud.getByRole("row", { name: /GPT Transcribe/ })).toContainText("Sends your audio to OpenAI, with your words and names as a hint.");
  await expect(cloud.getByRole("row", { name: /OpenAI-compatible/ })).toContainText("Sends your audio to the service you set up, with your words and names as a hint.");
  await expect(page.getByText("Helps the model spell them. A cloud service gets them too.")).toBeVisible();
  await expect(cloud.getByRole("button", { name: "Add API key" })).toBeVisible();
  await expect(cloud.getByRole("button", { name: "Set up" })).toBeVisible();

  await page.getByRole("radio", { name: "Hold" }).click();
  await expect.poll(async () => (await readSettings()).voice?.mode).toBe("hold");
  await expect(page.getByText("Talks while you hold the key or the button.")).toBeVisible();
});

test("a speech service at another address doesn't get the key of the one before, and the dialog says so", { tag: ["@settings"] }, async ({ page, request, baseURL }) => {
  await request.put("/api/speech/cloud/compatible", { headers: { origin: baseURL! }, data: { baseUrl: "https://one.example/v1", model: "whisper", key: "key-of-one" } });
  await page.goto("/settings/voice");
  await page.getByRole("radio", { name: "Cloud" }).click();
  await page.getByRole("button", { name: "Change" }).click();
  const dialog = page.getByRole("dialog", { name: "OpenAI-compatible service" });
  const removed = dialog.getByText("The saved key is for the old address. Saving removes it.");

  await dialog.getByLabel("Address").fill("https://one.example/openai/v1");
  await expect(dialog.getByPlaceholder("Leave empty to keep the saved key")).toBeVisible();
  await expect(removed).toHaveCount(0);
  await dialog.getByLabel("Address").fill("https://two.example/v1");
  await expect(dialog.getByPlaceholder("Leave empty if it needs none")).toBeVisible();
  await expect(removed).toBeVisible();
  const saved = page.waitForResponse((response) => response.request().method() === "PUT");
  await dialog.getByRole("button", { name: "Save" }).click();
  expect(await (await saved).json()).toMatchObject({ voice: { service: { baseUrl: "https://two.example/v1" } }, keys: { service: false } });
  await expect(dialog).toHaveCount(0);
});
