import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import { type CyclesFile, type LookFile, type MotionFile, PartsFile, type TourShot, USUAL_SHARE, USUAL_VIDEO } from "@kinemate/schema";
import { modulePaths } from "@kinemate/workspace";
import { type Browser, chromium, expect, type FrameLocator, type Page, test } from "@playwright/test";
import { ALL_FORMATS, FilePathSource, Input } from "mediabunny";
import { ask, choose, freshLine, modelUrl, openAndBuild, ready, reportGraphics, viewReady } from "./helpers";
import { conveyor, makeConveyor } from "./machines";

const line = freshLine("sharing");
test.beforeAll(makeConveyor);
test.beforeEach(async ({ baseURL }) => {
  // Kept for the next file, so a test must not get the choices of the one before.
  await ask(baseURL!, "settings", { share: USUAL_SHARE, video: USUAL_VIDEO });
});

const shareWindow = (page: Page) => page.getByRole("dialog", { name: /^(Share|File saved|Video saved)$/ });
/** Opens the Share window. A click right after the page loads can come before its buttons work, so it clicks until the window shows. */
const openShare = (page: Page) =>
  expect(async () => {
    if (!(await shareWindow(page).isVisible())) await page.getByRole("button", { name: "Share" }).click({ timeout: 5_000 });
    await expect(shareWindow(page)).toBeVisible({ timeout: 2_000 });
  }).toPass();
/** The customer's page in the Share window. */
const customerPage = (page: Page) => shareWindow(page).frameLocator('iframe[title="Customer preview"]');
const exportsFolder = () => path.join(line.workspace.path, "exports");

/** Imports the conveyor, which the real worker then processes. */
async function importConveyor(page: Page) {
  await openAndBuild(page, line.workspace.id);
  await choose(page, conveyor);
  await expect(ready(page)).toBeVisible({ timeout: 60_000 });
}

/** Gives the conveyor one sliding part, a saved view and its `tours`, with a private word in every field that must stay home. Returns the part's path. */
async function giveMotion(tours?: LookFile["tours"], time = 2): Promise<string> {
  const paths = modulePaths(line.workspace.path, "infeed");
  const { parts } = PartsFile.parse(JSON.parse(await readFile(paths.revisionCache("rev01").parts, "utf8")));
  const part = parts[0].path;
  const motion: MotionFile = {
    format: 1,
    fromProposal: "p001",
    belts: [],
    groups: [{ id: "private-supplier", name: "Private supplier", kind: "slide", parts: [part], axis: [0, 0, 1], travel: 50, modelledAt: 0, evidence: "Private reason", sure: "high" }],
    stations: [],
    steps: [{ id: "private-step", do: "move", group: "private-supplier", to: 50, profile: "air", start: { first: true }, time, why: "Private reason", by: "kinora" }],
  };
  const look: LookFile = { format: 1, views: [{ id: "v1", name: "Drive end", position: [2, -2, 2], target: [0, 0, 0] }], ...(tours && { tours }) };
  await Promise.all([writeFile(paths.motion, JSON.stringify(motion)), writeFile(paths.look, JSON.stringify(look))]);
  return part;
}

/** Opens a saved file as a customer does: from the disk, on a computer in the language `locale` with no internet. `trouble` gathers what must not happen. */
async function openFile(browser: Browser, file: string, locale: string): Promise<{ page: Page; trouble: string[] }> {
  const customer = await browser.newContext({ offline: true, locale });
  const page = await customer.newPage();
  const trouble: string[] = [];
  page.on("console", (message) => message.type() === "error" && trouble.push(message.text()));
  page.on("pageerror", (error) => trouble.push(error.message));
  page.on("request", (request) => /^(data|blob|file):/.test(request.url()) || trouble.push(`asked for ${request.url()}`));
  await page.goto(pathToFileURL(file).href);
  await expect(page.getByRole("toolbar", { name: "View" })).toBeVisible({ timeout: 30_000 });
  return { page, trouble };
}

/** Waits until the time of a customer's `page` goes on by itself. */
async function expectPlaying(page: Page | FrameLocator) {
  const time = page.getByRole("slider", { name: "Time in the cycle" });
  const before = await time.inputValue();
  await expect.poll(() => time.inputValue()).not.toBe(before);
}

test("a machine is saved as one file that a customer opens with no internet, plays, and finds nothing private in", { tag: ["@sharing"] }, async ({ page, browser }) => {
  test.setTimeout(120_000);
  await importConveyor(page);
  const part = await giveMotion();
  await page.goto(modelUrl(line.workspace.id));

  await test.step("the window shows the customer's own page, and a choice shows in it at once", async () => {
    await openShare(page);
    await expect(customerPage(page).getByRole("group", { name: "Player" })).toBeVisible({ timeout: 30_000 });
    const mark = customerPage(page).getByText("Made with Kinemate");
    await expect(mark).toBeVisible();
    await shareWindow(page).getByRole("switch", { name: "Watermark" }).click();
    // The page is made anew first, which took a busy Windows computer over 5 s.
    await expect(mark).toHaveCount(0, { timeout: 20_000 });
    // Closing it keeps the choice for next time, and saves no file.
    await page.keyboard.press("Escape");
    await expect(shareWindow(page)).toHaveCount(0);
    await openShare(page);
    await expect(shareWindow(page).getByRole("switch", { name: "Watermark" })).not.toBeChecked();
    expect(await readdir(exportsFolder())).toEqual([]);
  });

  await test.step("saves the file, and a second one beside it", async () => {
    await shareWindow(page).getByRole("button", { name: "Save file" }).click();
    await expect(shareWindow(page).getByText("Infeed.html")).toBeVisible();
    await expect(shareWindow(page).getByRole("button", { name: "Done" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(shareWindow(page)).toHaveCount(0);
    await openShare(page);
    await shareWindow(page).getByRole("button", { name: "Save file" }).click();
    await expect(shareWindow(page).getByText("Infeed 2.html")).toBeVisible();
    expect((await readdir(exportsFolder())).sort()).toEqual(["Infeed 2.html", "Infeed.html"]);
  });

  const file = path.join(exportsFolder(), "Infeed.html");
  // One 3D view at a time from here on: without a graphics chip, each open one slows down the others.
  await page.goto("about:blank");
  await test.step("the customer opens it, and the machine plays", async () => {
    const { page: customer, trouble } = await openFile(browser, file, "en-GB");
    await expect(customer).toHaveTitle("Infeed");
    await expect(customer.locator("html")).toHaveAttribute("lang", "en-GB");
    await expectPlaying(customer);
    await customer.getByRole("button", { name: "Pause" }).click();
    await expect(customer.getByRole("button", { name: "Play" })).toBeVisible();
    await customer.getByRole("button", { name: "Views" }).click();
    await customer.getByRole("menuitem", { name: "Drive end" }).click();
    await expect(customer.getByText("Made with Kinemate")).toHaveCount(0);
    expect(trouble).toEqual([]);
    await customer.context().close();
  });

  await test.step("a customer in a language Kinemate doesn't speak reads it in English", async () => {
    const { page: customer, trouble } = await openFile(browser, file, "de-DE");
    await expect(customer.locator("html")).toHaveAttribute("lang", "en");
    await expect(customer.getByRole("button", { name: "Fit to screen" })).toBeVisible();
    expect(trouble).toEqual([]);
    await customer.context().close();
  });

  await test.step("a page of another website shows it in a frame, where it plays in the customer's language", async () => {
    const customer = await (await browser.newContext({ locale: "en-GB" })).newPage();
    const trouble: string[] = [];
    customer.on("pageerror", (error) => trouble.push(error.message));
    await customer.route("http://files.example/Infeed.html", (route) => route.fulfill({ path: file }));
    await customer.route("http://intranet.example/", (route) => route.fulfill({ contentType: "text/html", body: '<!doctype html><html lang="de"><iframe src="http://files.example/Infeed.html" width="900" height="600"></iframe></html>' }));
    await customer.goto("http://intranet.example/");
    const framed = customer.frameLocator("iframe");
    await expect(framed.getByRole("toolbar", { name: "View" })).toBeVisible({ timeout: 30_000 });
    await expect(framed.locator("html")).toHaveAttribute("lang", "en-GB");
    await expectPlaying(framed);
    expect(trouble).toEqual([]);
    await customer.context().close();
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

/** Reads codec, pixel size, packet count and duration of a saved MP4 in `exports/`. */
async function videoStats(name: string) {
  const film = new Input({ source: new FilePathSource(path.join(exportsFolder(), name)), formats: ALL_FORMATS });
  try {
    const track = (await film.getPrimaryVideoTrack())!;
    return { codec: await track.getCodec(), width: await track.getDisplayWidth(), height: await track.getDisplayHeight(), packets: (await track.computePacketStats()).packetCount, duration: await film.computeDuration() };
  } finally {
    film.dispose();
  }
}

/** Opens the Share window on the Video tab and chooses `camera`. */
async function openVideo(page: Page, camera: string) {
  await openShare(page);
  const share = shareWindow(page);
  const pick = (name: string) => share.getByRole("radio", { name, exact: true }).click();
  await pick("Video");
  await share.getByRole("button", { name: "Camera: Showcase tour" }).click();
  await page.getByRole("menuitemradio", { name: camera }).click();
  return { share, pick };
}

test("a video of the cycle is recorded picture by picture, and a stray click doesn't stop it", { tag: ["@sharing"] }, async ({ page }) => {
  // A computer without a graphics chip takes a while for each picture.
  test.setTimeout(180_000);
  await importConveyor(page);
  await giveMotion();
  await page.goto(modelUrl(line.workspace.id));
  const { share, pick } = await openVideo(page, "Drive end");
  await pick("1:1");
  // Long enough for a stray click to come while it records.
  await pick("3 loops");
  await share.getByRole("button", { name: "Advanced" }).click();
  await pick("24");
  await expect(share.getByText(/^6\.0 s · 1080 × 1080 · up to /)).toBeVisible();

  // Some browsers can't make this kind of video, such as Chromium on Linux: then the window says so.
  const can = await page.evaluate(async () => (await VideoEncoder.isConfigSupported({ codec: "avc1.640028", width: 1080, height: 1080, framerate: 24 })).supported);
  const save = share.getByRole("button", { name: "Save video" });
  if (!can) {
    await expect(share.getByText("This browser can't make videos.")).toBeVisible();
    await expect(save).toBeDisabled();
    return;
  }
  // Before 15 s, Escape stops at once without asking; once recording, a stray click outside does nothing.
  await save.click();
  await expect(share.getByText(/^Frame [\d,]+ of 144$/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(save).toBeEnabled();
  await save.click();
  await expect(share.getByText(/^Frame [\d,]+ of 144$/)).toBeVisible();
  await page.mouse.click(5, 5);
  // The computer turns dark meanwhile: the film stays as light as its first picture.
  const ground = share.locator(".film-frame");
  const light = await ground.evaluate((frame) => getComputedStyle(frame).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });

  // In Safari, which freezes a page out of sight, it rests until the page is back.
  const sight = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await page.evaluate(() => Object.assign(window, { GestureEvent: Event }));
  await sight(true);
  const frame = share.getByText(/^Frame [\d,]+ of 144$/);
  let stood = "";
  await expect(async () => {
    const before = stood;
    stood = (await frame.textContent())!;
    expect(stood).toBe(before);
  }).toPass({ intervals: [1_500] });
  expect(stood).not.toBe("Frame 144 of 144");
  await sight(false);
  await expect(share.getByText("Infeed.mp4")).toBeVisible({ timeout: 120_000 });
  await expect(ground).toHaveCSS("background-color", light);
  const saved = await videoStats("Infeed.mp4");
  expect([saved.codec, saved.width, saved.height, saved.packets]).toEqual(["avc", 1080, 1080, 144]);
  expect(saved.duration).toBeCloseTo(6, 2);
});

test("someone who only watches opens another tour, can't change any, and picks it for a video", { tag: ["@sharing", "@motion"] }, async ({ page, browser }) => {
  test.setTimeout(60_000);
  await importConveyor(page);
  const shot = { from: [0, -1, 1], move: "hold", cycle: 1 } satisfies Partial<TourShot>;
  const shots: TourShot[] = [{ ...shot, id: "a", title: "The rod", seconds: 3, at: 0 }, { ...shot, id: "b", title: "Its end", seconds: 4, at: 3, transition: "cut" }];
  const tours: LookFile["tours"] = [{ id: "main" }, { id: "clip", name: "Short clip", shots }, { id: "none", name: "Nothing yet", shots: [] }];
  await giveMotion(tours);
  // One 3D view at a time: without a graphics chip, each open one slows down the others.
  await page.goto("about:blank");
  const watcher = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  await watcher.goto(`${modelUrl(line.workspace.id)}?view=motion`);

  const row = watcher.getByRole("region", { name: "Timeline" });
  await row.getByRole("button", { name: "Tours: Showcase tour" }).click({ timeout: 30_000 });
  const menu = watcher.getByRole("menu", { name: "Tours" });
  await expect(menu.getByRole("menuitemradio")).toHaveText([/^Showcase tour/, /^Short clip/, /^Nothing yet/]);
  // With no part hidden there is nothing to look at, so that row is off.
  await expect(menu.getByRole("menuitem")).toHaveText([/^Play tour/, /^Text style/, /^HiddenNone$/]);
  await expect(menu.getByRole("menuitem", { name: /^Hidden/ })).toBeDisabled();
  await menu.getByRole("menuitemradio", { name: "Short clip" }).click();
  await expect(row.getByRole("button", { name: /^Shot 1: The rod, / })).toBeVisible();

  await openShare(watcher);
  const share = shareWindow(watcher);
  await share.getByRole("radio", { name: "Video", exact: true }).click();
  await share.getByRole("button", { name: "Camera: Showcase tour" }).click();
  // The tour with no shots is no film.
  await expect(watcher.getByRole("menuitemradio")).toHaveText([/^Showcase tour\d+ s$/, "Short clip7 s", "Start view", "Drive end"]);
  await watcher.getByRole("menuitemradio", { name: "Short clip" }).click();
  await expect(share.getByText(/^7\.0 s · /)).toBeVisible();
  expect(JSON.parse(await readFile(modulePaths(line.workspace.path, "infeed").look, "utf8")).tours).toEqual(tours);
});

/** The row of the Share window that says which parts stay out of the HTML file, and its list of their names. */
const leaveOut = (page: Page) => shareWindow(page).getByRole("button", { name: /^Leave out: / });
const leftOut = (page: Page) => shareWindow(page).getByRole("list", { name: "Leave out" }).getByRole("listitem");
async function chooseLeaveOut(page: Page, choice: RegExp) {
  await leaveOut(page).click();
  await page.getByRole("menuitemradio", { name: choice }).click();
}
/** The customer's machine in the window once it shows, and how many parts it leaves out. */
async function shownMachine(page: Page) {
  const shown = customerPage(page).getByRole("img", { name: /^Infeed in 3D/ });
  await viewReady(shown);
  return async () => Number((await shown.getAttribute("data-hidden")) ?? 0);
}
/** Saves the file from the Share window as `name`, shuts the window, and gives how many bytes the file has. */
async function saveFile(page: Page, name: string): Promise<number> {
  await shareWindow(page).getByRole("button", { name: "Save file" }).click();
  // The name shows while the file is still being saved. Done says that it is there.
  await expect(shareWindow(page).getByRole("button", { name: "Done" })).toBeFocused();
  await expect(shareWindow(page).getByText(name)).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(shareWindow(page)).toHaveCount(0);
  return (await readFile(path.join(exportsFolder(), name))).length;
}

test("the parts the main tour hides stay out of a shared file unless you leave nothing out, and a video leaves them out as its tour does", { tag: ["@sharing"] }, async ({ page }) => {
  test.setTimeout(60_000);
  await importConveyor(page);
  const part = await giveMotion();
  await giveMotion([{ id: "main", hides: [part] }]);
  await page.goto(modelUrl(line.workspace.id));
  await openShare(page);
  const hides = await shownMachine(page);
  await expect(leaveOut(page)).toHaveAccessibleName("Leave out: Hidden in main tour");
  await expect(leftOut(page)).toHaveCount(1);
  const without = await hides();
  const small = await saveFile(page, "Infeed.html");

  await openShare(page);
  await chooseLeaveOut(page, /^Nothing$/);
  await expect(leftOut(page)).toHaveCount(0);
  await expect.poll(hides).toBe(without - 1);
  expect(await saveFile(page, "Infeed 2.html")).toBeGreaterThan(small);

  // Kept for the next file of this machine.
  await openShare(page);
  await expect(leaveOut(page)).toHaveAccessibleName("Leave out: Nothing");
  await shareWindow(page).getByRole("radio", { name: "Video", exact: true }).click();
  await expect(leaveOut(page)).toHaveCount(0);
  await expect(shareWindow(page).getByRole("img", { name: "The video", exact: true })).toHaveAttribute("data-film-hides", `${without}`, { timeout: 30_000 });
});

test("the parts you hid in the 3D view stay out of a shared file only when you say so, also for a machine with no motion", { tag: ["@sharing"] }, async ({ page }) => {
  test.setTimeout(60_000);
  await importConveyor(page);
  await page.goto(modelUrl(line.workspace.id));
  await openShare(page);
  // Nothing is hidden anywhere, so there is nothing to choose.
  await expect(leaveOut(page)).toHaveAccessibleName("Leave out: Nothing");
  await expect(leaveOut(page)).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(shareWindow(page)).toHaveCount(0);

  const tray = page.getByRole("listitem").filter({ hasText: "Cable Tray" });
  await tray.hover();
  await tray.getByRole("button", { name: /^Hide Cable Tray/ }).click();
  await openShare(page);
  const hides = await shownMachine(page);
  // What you hid only while you worked goes along until you say otherwise.
  await expect(leaveOut(page)).toHaveAccessibleName("Leave out: Nothing");
  await expect(leaveOut(page)).toBeEnabled();
  const whole = await hides();
  const big = await saveFile(page, "Infeed.html");

  await openShare(page);
  await chooseLeaveOut(page, /^Hidden in 3D view/);
  await expect(leftOut(page)).toHaveCount(1);
  await expect.poll(hides).toBeGreaterThan(whole);
  expect(await saveFile(page, "Infeed 2.html")).toBeLessThan(big);
});

test("a shared file plays every cycle of the machine, or the one you chose and says nothing of the others", { tag: ["@sharing"] }, async ({ page, browser }) => {
  test.setTimeout(120_000);
  await importConveyor(page);
  await giveMotion();
  const file = modulePaths(line.workspace.path, "infeed").motion;
  const { fromProposal, steps, belts, groups, stations }: MotionFile = JSON.parse(await readFile(file, "utf8"));
  const cycles = [{ id: "c1", name: "Good parts", fromProposal, steps }, { id: "c2", name: "Scrap", steps: steps.map((step) => ({ ...step, time: 4 })) }];
  await writeFile(file, JSON.stringify({ format: 2, belts, groups, stations, cycles } satisfies CyclesFile));
  await page.goto(`/workspaces/${line.workspace.id}/modules/infeed/model`);

  await openShare(page);
  const which = shareWindow(page).getByRole("button", { name: /^Cycle: / });
  await expect(which).toHaveText("All 2 cycles");
  await expect(customerPage(page).getByRole("radiogroup", { name: "Cycles" }).getByRole("radio")).toHaveCount(2, { timeout: 30_000 });
  await saveFile(page, "Infeed.html");
  await openShare(page);
  await which.click();
  await page.getByRole("menuitemradio", { name: "Scrap" }).click();
  await expect(customerPage(page).getByRole("group", { name: "Player" })).toContainText("/ 4.0 s", { timeout: 30_000 });
  await expect(customerPage(page).getByRole("radiogroup")).toHaveCount(0);
  await saveFile(page, "Infeed 2.html");
  expect(await readFile(path.join(exportsFolder(), "Infeed 2.html"), "utf8")).not.toMatch(/Good parts|Scrap/);

  // One 3D view at a time: without a graphics chip, each open one slows down the others.
  await page.goto("about:blank");
  const { page: customer, trouble } = await openFile(browser, path.join(exportsFolder(), "Infeed.html"), "en-GB");
  const player = customer.getByRole("group", { name: "Player" });
  await expect(player).toContainText("/ 2.0 s");
  await customer.getByRole("radio", { name: "Scrap" }).click();
  await expect(player).toContainText("/ 4.0 s");
  await expectPlaying(customer);
  expect(trouble).toEqual([]);
  await customer.context().close();
});

test("a shared file has the visual style of the Look page until you choose another, also on a computer that can't draw it", { tag: ["@sharing", "@look"] }, async ({ page }) => {
  test.setTimeout(60_000);
  await reportGraphics(page, "SwiftShader");
  await importConveyor(page);
  const { look } = modulePaths(line.workspace.path, "infeed");
  await writeFile(look, JSON.stringify({ format: 1, style: { visual: "outline" } }));
  await page.goto(modelUrl(line.workspace.id));
  await openShare(page);
  const style = shareWindow(page).getByRole("button", { name: /^Visual style: / });
  const styleIn = async (name: string) => /"style":"(\w+)"/.exec(await readFile(path.join(exportsFolder(), name), "utf8"))?.[1];
  await expect(style).toHaveAccessibleName("Visual style: Outline");
  await saveFile(page, "Infeed.html");
  expect(await styleIn("Infeed.html")).toBe("outline");

  await openShare(page);
  await style.click();
  await page.getByRole("menuitemradio", { name: "Realistic" }).click();
  await expect(style).toHaveAccessibleName("Visual style: Realistic");
  await saveFile(page, "Infeed 2.html");
  expect(await styleIn("Infeed 2.html")).toBe("realistic");
  // The Look page keeps its own.
  expect(JSON.parse(await readFile(look, "utf8")).style).toEqual({ visual: "outline" });

  // A video is drawn here, so with no graphics chip it is shaded.
  await openShare(page);
  await shareWindow(page).getByRole("radio", { name: "Video", exact: true }).click();
  await expect(style).toHaveAccessibleName("Visual style: Shaded");
  await expect(style).toBeDisabled();

  // A ray traced picture is a still: Realistic goes out in its place.
  await writeFile(look, JSON.stringify({ format: 1, style: { visual: "raytraced" } }));
  await page.reload();
  await openShare(page);
  await shareWindow(page).getByRole("radio", { name: "HTML file", exact: true }).click();
  await style.click();
  await expect(page.getByRole("menuitemradio", { name: /^Realistic/ })).toContainText("Look");
  await expect(page.getByRole("menuitemradio", { name: "Ray traced" })).toHaveCount(0);
});

test("a video can't be ray traced on a computer without WebGPU, and the menu says why", { tag: ["@sharing", "@look"] }, async ({ page, baseURL }) => {
  test.setTimeout(60_000);
  await importConveyor(page);
  // Shaded: a Realistic film takes seconds a picture where the graphics chip is only told.
  await ask(baseURL!, "settings", { video: { ...USUAL_VIDEO, style: "shaded" } });
  await page.setViewportSize({ width: 1100, height: 460 });
  await reportGraphics(page, "Test graphics chip");
  await page.addInitScript(() => Object.defineProperty(navigator, "gpu", { value: undefined }));
  await page.goto(modelUrl(line.workspace.id));
  await openShare(page);
  await shareWindow(page).getByRole("radio", { name: "Video", exact: true }).click();
  await shareWindow(page).getByRole("button", { name: "Visual style: Shaded" }).click();
  await expect(page.getByRole("menuitemradio", { name: "Ray traced" })).toBeDisabled();
  await expect(page.getByText("Needs WebGPU and a newer graphics chip", { exact: true })).toBeVisible();
});

test("the Share window says why a machine can't be shared yet, in place of the picture", { tag: ["@sharing"] }, async ({ page }) => {
  await openAndBuild(page, line.workspace.id);
  const broken = path.join(line.parent, "broken.stp");
  await writeFile(broken, "ISO-10303-21;\r\nHEADER;\r\nENDSEC;\r\nEND-ISO-10303-21;\r\n");
  await choose(page, broken);
  await expect(page.getByText("Imported as rev01")).toBeVisible();
  await page.goto(modelUrl(line.workspace.id));
  await openShare(page);
  await expect(shareWindow(page).getByText("No picture yet")).toBeVisible();
  await expect(shareWindow(page).getByRole("status").filter({ hasText: "No picture yet" })).toContainText(/\w+\./);
  await expect(shareWindow(page).getByRole("button", { name: "Try again" })).toBeEnabled();
});

test("@local a short film is estimated, saved as a ray traced MP4, and asks before stopping a longer one", { tag: ["@local", "@sharing", "@look"] }, async ({ baseURL }) => {
  test.setTimeout(120_000);
  const gpuBrowser = await chromium.launch({
    channel: "chromium",
    args: ["--use-gl=angle", "--use-angle=metal", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist"],
  });
  try {
    const context = await gpuBrowser.newContext({ baseURL });
    const page = await context.newPage();
    await importConveyor(page);
    await giveMotion(undefined, 0.25);
    await page.goto(modelUrl(line.workspace.id));
    const { share, pick } = await openVideo(page, "Drive end");
    await share.getByRole("button", { name: /^Visual style: / }).click();
    await page.getByRole("menuitemradio", { name: "Ray traced" }).click();
    await pick("1:1");
    await share.getByRole("button", { name: "Advanced" }).click();
    await expect(share.getByRole("radiogroup", { name: "Quality" })).toBeVisible();
    await pick("24");
    // Wait for the 3-picture estimate before saving.
    await expect(share.getByText(/^0\.3 s · 1080 × 1080 · up to .* · about /)).toBeVisible({ timeout: 45_000 });

    await share.getByRole("button", { name: "Save video" }).click();
    await expect(share.getByText("Infeed.mp4")).toBeVisible({ timeout: 60_000 });
    expect(await videoStats("Infeed.mp4")).toMatchObject({ codec: "avc", width: 1080, height: 1080, packets: 6 });

    // A longer recording asks once it has run for 15 s; Escape answers Keep going, Stop recording drops it.
    await share.getByRole("button", { name: "Done" }).click();
    await expect(share).toHaveCount(0);
    await openVideo(page, "Drive end");
    await pick("3 loops");
    await share.getByRole("button", { name: "Advanced" }).click();
    await pick("60");
    await pick("Best");
    await share.getByRole("button", { name: "Save video" }).click();
    const frameCounter = share.getByText(/^Frame \d+ of 45$/);
    await expect(frameCounter).toBeVisible({ timeout: 30_000 });
    const started = Date.now();
    // Wait until a frame finishes after the 15 s mark so `workedMs >= 15_000` is in state.
    let seenAtMark = "";
    await expect(async () => {
      const now = (await frameCounter.textContent()) ?? "";
      expect(Date.now() - started).toBeGreaterThanOrEqual(15_000);
      if (!seenAtMark) seenAtMark = now;
      expect(now).not.toBe(seenAtMark);
    }).toPass({ timeout: 35_000, intervals: [500] });
    await share.getByRole("button", { name: "Cancel" }).click();
    await expect(share.getByText("Stop recording?")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(share.getByText("Stop recording?")).toHaveCount(0);
    await expect(share.getByRole("button", { name: "Recording…" })).toBeVisible();
    await share.getByRole("button", { name: "Cancel" }).click();
    await share.getByRole("button", { name: "Stop recording" }).click();
    await expect(share.getByRole("button", { name: "Save video" })).toBeVisible({ timeout: 10_000 });
    expect(await readdir(exportsFolder())).toEqual(["Infeed.mp4"]);
  } finally {
    await gpuBrowser.close();
  }
});
