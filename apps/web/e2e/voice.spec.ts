import path from "node:path";
import { expect, test } from "@playwright/test";
import { testHome } from "../playwright.config";
import { changeSettings, readSettings } from "./provider";

// Settings › Voice. No test downloads a model: downloads are tested in packages/speech.

test.afterEach(async () => {
  await changeSettings({ voice: undefined });
});

test("Settings › Voice lists the speech models and where they go, shows the cloud services, and saves the mode", async ({ page }) => {
  await page.goto("/settings/voice");
  await expect(page.getByRole("heading", { name: "Voice", exact: true }).first()).toBeVisible();

  const local = page.getByRole("table", { name: "Speech models on this computer" });
  // A header row and seven models, each with its own Download button.
  await expect(local.getByRole("row")).toHaveCount(8);
  await expect(local.getByRole("button", { name: /^Download / })).toHaveCount(7);
  await expect(local.getByRole("row", { name: /Whisper Tiny/ })).toContainText("46 MB");
  await expect(page.getByText(path.join(testHome, "speech-models"), { exact: true })).toBeVisible();

  await page.getByRole("radio", { name: "Cloud" }).click();
  const cloud = page.getByRole("table", { name: "Speech services in the cloud" });
  await expect(cloud.getByRole("row", { name: /GPT Transcribe/ })).toContainText("Sends your audio to OpenAI.");
  await expect(cloud.getByRole("button", { name: "Add API key" })).toBeVisible();
  await expect(cloud.getByRole("button", { name: "Set up" })).toBeVisible();

  await page.getByRole("radio", { name: "Hold" }).click();
  await expect.poll(async () => (await readSettings()).voice?.mode).toBe("hold");
  await expect(page.getByText("Talks while you hold the key or the button.")).toBeVisible();
});
