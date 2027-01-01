import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server, type ServerResponse } from "node:http";
import path from "node:path";
import { EMPTY_MOTION } from "@kinemate/schema";
import { expect, type Page, test } from "@playwright/test";
import { zipSync } from "fflate";
import { libraryPort, testHome, testWorkspaces } from "../playwright.config";
import { freshLine, preview, viewReady } from "./helpers";
import { makeConveyor } from "./machines";
import { openMotion } from "./motion-page";
import { changeSettings } from "./provider";

// The Library with lists of its own, served from here: one as it was published for 0.1.0, and one with more machines.
// Reading a list and downloading are tested in packages/library and samples.test.ts.

const address = `http://127.0.0.1:${libraryPort}`;
const lists = path.resolve("..", "..", "packages", "library", "test");
/** What the server gives by path. A function answers in its own time. */
const served = new Map<string, Buffer | ((response: ServerResponse) => void)>();
let server: Server;

test.beforeAll(async () => {
  server = createServer((request, response) => {
    const answer = served.get(request.url!);
    if (!answer) return response.writeHead(404).end();
    return typeof answer === "function" ? answer(response) : response.end(answer);
  });
  await new Promise<void>((done) => server.listen(libraryPort, "127.0.0.1", done));
});
test.afterAll(async () => {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
});
// Each test starts as a computer that has no list and no machine yet, and leaves it so for the other files.
const forgetLibrary = () => rm(path.join(testHome, "library"), { recursive: true, force: true, maxRetries: 5 });
test.beforeEach(forgetLibrary);
test.afterEach(async () => {
  served.clear();
  await forgetLibrary();
});

/** Serves `bytes` at `at`, and gives what a list says of them. */
function serve(at: string, bytes: Buffer, answer: Buffer | ((response: ServerResponse) => void) = bytes) {
  served.set(at, answer);
  return { url: `${address}${at}`, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}
/** Serves one of the lists of packages/library, changed by `change`. Its pictures are one of the app's own. */
async function serveList(name: string, change: (list: { items: Record<string, unknown>[] }) => void = () => {}) {
  const list = JSON.parse(await readFile(path.join(lists, name), "utf8"));
  const tiles = path.resolve("public", "tiles");
  const picture = serve("/picture.webp", await readFile(path.join(tiles, (await readdir(tiles)).find((file) => file.endsWith(".webp"))!)));
  for (const item of list.items) if (item.picture) item.picture = { light: picture, dark: picture };
  change(list);
  served.set("/list.json", Buffer.from(JSON.stringify(list)));
}

const machine = (page: Page, name: string) => page.getByRole("main").getByRole("article").filter({ has: page.getByRole("heading", { name, exact: true }) });
const names = (page: Page) => page.getByRole("main").getByRole("article").getByRole("heading").allInnerTexts();
const details = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const fact = (page: Page, name: string, of: string) => details(page, name).locator("dl > div").filter({ has: page.getByText(of, { exact: true }) }).locator("dd");
async function openDetails(page: Page, name: string) {
  await page.getByRole("button", { name: `Details of ${name}` }).click();
  await expect(details(page, name)).toBeVisible();
}

test("the Library is in the sidebar, and shows each machine with its picture and its facts", { tag: ["@library"] }, async ({ page }) => {
  await serveList("list-with-three.json");
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Library" }).click();
  await expect(page).toHaveURL("/library");
  await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
  await expect.poll(() => names(page)).toEqual(["Palletizing cell", "Rotary assembly machine", "Telescopic AMR"]);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Library" })).toHaveAttribute("aria-current", "page");
  // One section alone has no name over it.
  await expect(page.getByText("From Kinemate")).toHaveCount(0);

  const rotary = machine(page, "Rotary assembly machine");
  await expect(rotary).toContainText("Assembles a regulator every 4.5 s");
  await expect(rotary).toContainText("16.5 MB");
  // The helper fetched the picture: the page itself never asks the internet.
  const shown = rotary.locator("img:visible");
  await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(new URL((await shown.getAttribute("src"))!, page.url()).origin).toBe(new URL(page.url()).origin);

  await openDetails(page, "Rotary assembly machine");
  await expect(details(page, "Rotary assembly machine").getByRole("listitem")).toHaveText(["Machine", "Assembly", "Rotary table", "Conveyor"]);
  await expect(fact(page, "Rotary assembly machine", "Type")).toHaveText("RA-800");
  await expect(fact(page, "Rotary assembly machine", "Made by")).toHaveText("Yi Xian, Kinemate");
  await expect(fact(page, "Rotary assembly machine", "Licence")).toHaveText("CC BY 4.0");
  await expect(fact(page, "Rotary assembly machine", "Motion")).toHaveText("3 cycles");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // How many cycles says something only when there is more than one.
  await openDetails(page, "Telescopic AMR");
  await expect(fact(page, "Telescopic AMR", "Motion")).toHaveText("Included");
  await expect(fact(page, "Telescopic AMR", "Designs")).toHaveCount(0);
});

test("the list as it was published for 0.1.0 shows its one machine, with no facts it doesn't have", { tag: ["@library"] }, async ({ page }) => {
  await serveList("list-as-in-0.1.0.json");
  await page.goto("/library");
  await expect.poll(() => names(page)).toEqual(["Palletizing cell"]);
  await expect(machine(page, "Palletizing cell").getByRole("button", { name: "Download: Palletizing cell" })).toBeEnabled();
  await expect(machine(page, "Palletizing cell").locator("img")).toHaveCount(0);
  await openDetails(page, "Palletizing cell");
  await expect(details(page, "Palletizing cell").getByRole("term")).toHaveText(["Motion", "Edition", "On the disk"]);
  await expect(fact(page, "Palletizing cell", "Motion")).toHaveText("Made in the guide");
  await expect(details(page, "Palletizing cell").locator("[data-picture]")).toHaveCount(0);
});

test("with no internet the Library says so, and a machine that isn't here waits for it", { tag: ["@library"] }, async ({ page }) => {
  await page.goto("/library");
  await expect(page.getByRole("heading", { name: "No connection to the library" })).toBeVisible();
  // No test asks the internet, so the download that fails below is one of this server's too.
  await serveList("list-with-three.json", ({ items }) => void Object.assign(items[2].zip as object, { url: `${address}/gone.zip` }));
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => names(page)).toHaveLength(3);

  // The list from before stays when the internet goes.
  served.clear();
  await page.reload();
  await expect.poll(() => names(page)).toHaveLength(3);
  await page.context().setOffline(true);
  await expect(machine(page, "Telescopic AMR")).toContainText("Needs the internet");
  await expect(machine(page, "Telescopic AMR").getByRole("button", { name: "Download: Telescopic AMR" })).toBeDisabled();
  await page.context().setOffline(false);
  await expect(machine(page, "Telescopic AMR")).toContainText("7.6 MB");

  await machine(page, "Telescopic AMR").getByRole("button", { name: /^Download/ }).click();
  await expect(machine(page, "Telescopic AMR").getByRole("alert")).toBeVisible();
  await expect(machine(page, "Telescopic AMR").getByRole("button", { name: /^Download/ })).toBeEnabled();
});

test("another version of Kinemate asks for the list again at once, and shows the one from before with no internet", { tag: ["@library"] }, async ({ page }) => {
  const shows = async (...machines: string[]) => {
    await page.goto("/library");
    await expect.poll(() => names(page)).toEqual(machines);
  };
  await serveList("list-as-in-0.1.0.json");
  await shows("Palletizing cell");
  await serveList("list-with-three.json");
  await shows("Palletizing cell");

  // The list as the version before this one kept it.
  const file = path.join(testHome, "library", "list.json");
  await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, "utf8")), version: "0.0.9" }));
  served.clear();
  await shows("Palletizing cell");
  await serveList("list-with-three.json");
  await shows("Palletizing cell", "Rotary assembly machine", "Telescopic AMR");
});

test("the first start leads to the Library once it has more than the sample machine", { tag: ["@library", "@welcome"] }, async ({ page }) => {
  const openLastStep = async () => {
    await page.goto("/welcome");
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await page.getByRole("button", { name: "Set up later" }).click();
    await expect(page.getByRole("button", { name: /^Try the sample machine/ })).toContainText("30 MB");
  };
  const more = page.getByRole("button", { name: "Browse library" });
  await serveList("list-as-in-0.1.0.json");
  await openLastStep();
  await expect(more).toHaveCount(0);
  await forgetLibrary();
  await serveList("list-with-three.json");
  await openLastStep();
  await more.click();
  await expect(page).toHaveURL("/library");
  await expect.poll(() => names(page)).toHaveLength(3);
});

test.describe("a machine with its module", () => {
  const line = freshLine("library");
  const opened = path.join(testWorkspaces, "library-opened");
  test.beforeAll(() => makeConveyor());
  test.beforeEach(async () => {
    await mkdir(opened, { recursive: true });
    await changeSettings({ defaultFolder: opened });
  });
  test.afterEach(async () => {
    await changeSettings({ defaultFolder: null });
    await rm(opened, { recursive: true, force: true, maxRetries: 5 });
  });

  test("downloads, can be cancelled, opens as a workspace of its own, and can be removed again", { tag: ["@library", "@home"] }, async ({ page }) => {
    await openMotion(page, line.workspace.id);
    // It imports a machine and opens the 3D view twice.
    test.setTimeout(120_000);
    // What is in a sample's zip: the module as Kinemate keeps it.
    const folder = path.join(line.workspace.path, "modules", "infeed");
    const files: Record<string, Uint8Array> = {};
    for (const part of ["source", "cache", "current.json", "placement.json"].filter((name) => existsSync(path.join(folder, name)))) {
      const inside = part.endsWith(".json") ? [""] : await readdir(path.join(folder, part), { recursive: true, withFileTypes: true }).then((all) => all.filter((one) => one.isFile()).map((one) => path.relative(path.join(folder, part), path.join(one.parentPath, one.name))));
      for (const name of inside) files[["module", part, ...name.split(path.sep)].filter(Boolean).join("/")] = await readFile(path.join(folder, part, name));
    }
    files["module/motion.json"] = Buffer.from(JSON.stringify(EMPTY_MOTION));
    const zip = Buffer.from(zipSync(files, { level: 1 }));
    // Half of it comes at once. The rest waits for `rest`.
    let rest = () => {};
    const halves = (response: ServerResponse) => {
      response.write(zip.subarray(0, zip.length / 2));
      rest = () => response.end(zip.subarray(zip.length / 2));
    };
    await serveList("list-with-three.json", ({ items }) => {
      items[1].zip = { ...serve("/rotary.zip", zip, halves), unpacked: Object.values(files).reduce((sum, file) => sum + file.length, 0) };
    });

    await page.goto("/library");
    const rotary = machine(page, "Rotary assembly machine");
    const button = (words: string) => rotary.getByRole("button", { name: `${words}: Rotary assembly machine` });
    // The second press of a double-click comes down on Cancel, and must not stop it.
    await button("Download").dblclick({ delay: 100 });
    await expect(rotary.getByRole("progressbar")).toHaveAttribute("aria-valuenow", /^(49|50)$/);
    await page.waitForTimeout(600);
    // And the second press of one on Cancel comes down on Download, and must not start it again.
    await button("Cancel").dblclick({ delay: 100 });
    await expect(button("Download")).toBeVisible();
    await page.waitForTimeout(600);
    await expect(button("Download")).toBeVisible();
    await expect(rotary.getByRole("alert")).toHaveCount(0);

    // It goes on while you are on another page.
    await button("Download").click();
    await expect(rotary.getByRole("progressbar")).toHaveAttribute("aria-valuenow", /^(49|50)$/);
    await page.goto("/");
    rest();
    await page.goto("/library");
    await expect(rotary).toContainText("On this computer");

    // It has a motion, so it opens on the Motion page. The guide runs on another machine, so there is none.
    await button("Open").click();
    await expect(page).toHaveURL(/\/modules\/rotary-assembly-machine\/model\?view=motion$/, { timeout: 20_000 });
    await viewReady(preview(page));
    await expect(page.getByRole("button", { name: /^Getting started/ })).toHaveCount(0);
    expect(await readdir(opened)).toEqual(["Rotary assembly machine.kinemate"]);

    await page.goto("/library");
    await openDetails(page, "Rotary assembly machine");
    await details(page, "Rotary assembly machine").getByRole("button", { name: "Remove download" }).click();
    const asks = details(page, "Remove this download?");
    await expect(asks).toContainText("Your workspaces stay.");
    await asks.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(details(page, "Rotary assembly machine").getByRole("button", { name: /^Download/ })).toBeVisible();
    expect(await readdir(opened)).toEqual(["Rotary assembly machine.kinemate"]);
  });
});
