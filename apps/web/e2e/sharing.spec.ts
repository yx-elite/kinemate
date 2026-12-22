import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import { type LookFile, type MotionFile, PartsFile, USUAL_SHARE } from "@kinemate/schema";
import { modulePaths } from "@kinemate/workspace";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { ask, choose, freshLine, openAndBuild, ready } from "./helpers";
import { conveyor, makeConveyor } from "./motion-page";

const line = freshLine("sharing");
test.beforeAll(makeConveyor);
test.beforeEach(async ({ baseURL }) => {
  // Kept for the next file, so a test must not get the choices of the one before.
  await ask(baseURL!, "settings", { share: USUAL_SHARE });
});

const shareWindow = (page: Page) => page.getByRole("dialog", { name: /^(Share|File saved)$/ });
/** The customer's page in the Share window. */
const customerPage = (page: Page) => shareWindow(page).frameLocator('iframe[title="What your customer sees"]');
const exportsFolder = () => path.join(line.workspace.path, "exports");

/** Gives the conveyor one sliding part and a saved view, with a private word in every field that must stay home. Returns the part's path. */
async function giveMotion(): Promise<string> {
  const paths = modulePaths(line.workspace.path, "infeed");
  const { parts } = PartsFile.parse(JSON.parse(await readFile(paths.revisionCache("rev01").parts, "utf8")));
  const part = parts[0].path;
  const motion: MotionFile = {
    format: 1,
    fromProposal: "p001",
    belts: [],
    groups: [{ id: "private-supplier", name: "Private supplier", kind: "slide", parts: [part], axis: [0, 0, 1], travel: 50, modelledAt: 0, evidence: "Private reason", sure: "high" }],
    stations: [],
    steps: [{ id: "private-step", do: "move", group: "private-supplier", to: 50, profile: "air", start: { first: true }, time: 2, why: "Private reason", by: "kinora" }],
  };
  const look: LookFile = { format: 1, views: [{ id: "v1", name: "Drive end", position: [2, -2, 2], target: [0, 0, 0] }] };
  await Promise.all([writeFile(paths.motion, JSON.stringify(motion)), writeFile(paths.look, JSON.stringify(look))]);
  return part;
}

/** Opens a saved file as a customer does: from the disk, on a computer with no internet. `trouble` gathers what must not happen. */
async function openFile(browser: Browser, file: string): Promise<{ page: Page; trouble: string[] }> {
  const customer = await browser.newContext({ offline: true });
  const page = await customer.newPage();
  const trouble: string[] = [];
  page.on("console", (message) => message.type() === "error" && trouble.push(message.text()));
  page.on("pageerror", (error) => trouble.push(error.message));
  page.on("request", (request) => /^(data|blob|file):/.test(request.url()) || trouble.push(`asked for ${request.url()}`));
  await page.goto(pathToFileURL(file).href);
  await expect(page.getByRole("toolbar", { name: "View" })).toBeVisible({ timeout: 30_000 });
  return { page, trouble };
}

test("a machine is saved as one file that a customer opens with no internet, plays, and finds nothing private in", { tag: ["@sharing"] }, async ({ page, browser }) => {
  // The real worker processes the conveyor first.
  test.setTimeout(120_000);
  await openAndBuild(page, line.workspace.id);
  await choose(page, conveyor);
  await expect(ready(page)).toBeVisible({ timeout: 60_000 });
  const part = await giveMotion();
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed/model`);

  await test.step("the window shows the customer's own page, and a choice shows in it at once", async () => {
    await page.getByRole("button", { name: "Share" }).click();
    await expect(customerPage(page).getByRole("group", { name: "Player" })).toBeVisible({ timeout: 30_000 });
    const mark = customerPage(page).getByText("Made with Kinemate");
    await expect(mark).toBeVisible();
    await shareWindow(page).getByRole("switch", { name: "Watermark" }).click();
    await expect(mark).toHaveCount(0);
    // Closing it keeps the choice for next time, and saves no file.
    await page.keyboard.press("Escape");
    await expect(shareWindow(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Share" }).click();
    await expect(shareWindow(page).getByRole("switch", { name: "Watermark" })).not.toBeChecked();
    expect(await readdir(exportsFolder())).toEqual([]);
  });

  await test.step("saves the file, and a second one beside it", async () => {
    await shareWindow(page).getByRole("button", { name: "Save file" }).click();
    await expect(shareWindow(page).getByText("Infeed.html")).toBeVisible();
    await expect(shareWindow(page).getByRole("button", { name: "Done" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(shareWindow(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Share" }).click();
    await shareWindow(page).getByRole("button", { name: "Save file" }).click();
    await expect(shareWindow(page).getByText("Infeed 2.html")).toBeVisible();
    expect((await readdir(exportsFolder())).sort()).toEqual(["Infeed 2.html", "Infeed.html"]);
  });

  const file = path.join(exportsFolder(), "Infeed.html");
  await test.step("the customer opens it, and the machine plays", async () => {
    const { page: customer, trouble } = await openFile(browser, file);
    await expect(customer).toHaveTitle("Infeed");
    const time = customer.getByRole("slider", { name: "Time in the cycle" });
    const before = await time.inputValue();
    await expect.poll(() => time.inputValue()).not.toBe(before);
    await customer.getByRole("button", { name: "Pause" }).click();
    await expect(customer.getByRole("button", { name: "Play" })).toBeVisible();
    await customer.getByRole("button", { name: "Views" }).click();
    await customer.getByRole("menuitem", { name: "Drive end" }).click();
    await expect(customer.getByText("Made with Kinemate")).toHaveCount(0);
    expect(trouble).toEqual([]);
  });

  await test.step("a file from a newer Kinemate says so, and shows nothing half", async () => {
    const newer = path.join(line.parent, "newer.html");
    await writeFile(newer, (await readFile(file, "utf8")).replace('"format":1', '"format":2'));
    const customer = await (await browser.newContext({ offline: true })).newPage();
    await customer.goto(pathToFileURL(newer).href);
    await expect(customer.getByText("made with a newer Kinemate")).toBeVisible();
  });

  await test.step("nothing private is in the file, nor in its packed model", async () => {
    const text = await readFile(file, "utf8");
    const packed = /id="model">([^<]+)</.exec(text)![1];
    const model = gunzipSync(Buffer.from(packed, "base64")).toString("latin1");
    const names = part.split("/");
    for (const word of ["Private", "private-", ...names]) {
      expect(text.replace(packed, "")).not.toContain(word);
      expect(model).not.toContain(word);
    }
  });
});

test("the Share window says why a machine can't be shared yet, in place of the picture", { tag: ["@sharing"] }, async ({ page }) => {
  await openAndBuild(page, line.workspace.id);
  const broken = path.join(line.parent, "broken.stp");
  await writeFile(broken, "ISO-10303-21;\r\nHEADER;\r\nENDSEC;\r\nEND-ISO-10303-21;\r\n");
  await choose(page, broken);
  await expect(page.getByText("Imported as rev01")).toBeVisible();
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed/model`);
  await page.getByRole("button", { name: "Share" }).click();
  await expect(shareWindow(page).getByText("No picture yet")).toBeVisible();
  await expect(shareWindow(page).getByRole("status").filter({ hasText: "No picture yet" })).toContainText(/\w+\./);
  await expect(shareWindow(page).getByRole("button", { name: "Try again" })).toBeEnabled();
});
