import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { secondHelper, testWorkspaces } from "../playwright.config";

/**
 * Gives each test a new "Line" workspace in its own folder, `parent`, and deletes the folder after
 * the test. Big test files stay inside `parent`, so they never stay behind either. With `perTest` each test has a folder of its
 * own name: the helper knows a module's last run and its builder by its folder, so a new workspace in the folder of the test
 * before would show that test's.
 */
export function freshLine(folder: string, { perTest = false }: { perTest?: boolean } = {}) {
  const line = { parent: path.join(testWorkspaces, folder), workspace: { id: "", path: "" } };
  test.beforeEach(async ({ baseURL }, testInfo) => {
    if (perTest) line.parent = path.join(testWorkspaces, `${folder}-${testInfo.title.replace(/\W+/g, "-").slice(0, 40)}`);
    line.workspace = await makeLine(baseURL!, line.parent);
  });
  test.afterEach(async ({ browser }) => {
    await closeWindows(browser);
    // The helper may still finish writing a file there, and Windows then refuses for a moment.
    await rm(line.parent, { recursive: true, force: true, maxRetries: 5 });
  });
  return line;
}

/**
 * Closes every window of the test browser. Run it after each test that opens windows itself
 * (`browser.newContext`): Playwright leaves them open, each with its 3D view and its builder's
 * heartbeat, so they pile up and slow every test after them. They also keep files open.
 *
 * Without a graphics chip, a page whose 3D view still plays took 9 to 144 s to close, because each
 * test is recorded. An empty page takes 1 s. The page of a failed test stays as it is, for its recording.
 */
export const closeWindows = (browser: Browser) =>
  Promise.all(
    browser.contexts().map(async (context) => {
      if (test.info().status === "passed") await Promise.all(context.pages().map((page) => page.goto("about:blank").catch(() => undefined)));
      await context.close();
    }),
  );

/** Sends a change to a helper the way its own screens do. */
export const post = (helper: string, route: string, data: object) =>
  fetch(`${helper}/api/${route}`, { method: "POST", headers: { origin: helper, "content-type": "application/json" }, body: JSON.stringify(data) });

/** `post`, then checks it worked and returns the answer. */
export async function ask(helper: string, route: string, data: object) {
  const response = await post(helper, route, data);
  const body = await response.json();
  expect(response.ok, JSON.stringify(body)).toBe(true);
  return body;
}

/** A new workspace "Line" in an empty `parent`, with one module, Infeed. */
export async function makeLine(helper: string, parent: string): Promise<{ id: string; path: string }> {
  await rm(parent, { recursive: true, force: true });
  await mkdir(parent, { recursive: true });
  const workspace = await ask(helper, "workspaces", { parent, name: "Line" });
  await ask(helper, `workspaces/${workspace.id}/modules`, { name: "Infeed" });
  return workspace;
}

/**
 * A window of Engineer B on Computer B, the second helper (playwright.config.ts). With a `workspace`, that computer opens the same
 * folder first, as on a shared drive.
 */
export async function onSecondComputer(browser: Browser, workspace?: { path: string }): Promise<Page> {
  if (workspace) await ask(secondHelper, "workspaces/open", { path: workspace.path });
  return (await browser.newContext({ baseURL: secondHelper })).newPage();
}

/** Where the panels beside the 3D view stand on a new computer. */
export const BOTH_SIDES = { left: [["parts"]], right: [["details", "chat"]], float: [] };

/** The link of a module on its workspace's page: its tile, or its row in the list. */
export const tile = (page: Page, module: string) => page.getByRole("main").getByRole("link", { name: module, exact: true });
/** The whole tile or row of a module there, with what stands on it. */
export const tileCard = (page: Page, module: string) => page.getByRole("article").filter({ has: page.getByRole("link", { name: module, exact: true }) });

export const sourceCard = (page: Page) => page.getByRole("region", { name: "Source files" });
/** The Overview's preview of a processed revision: it shows once processing has made the 3D model. */
export const ready = (page: Page) => page.getByRole("link", { name: /^Open rev\d+ in 3D$/ });

/** Imports `file` through the Import STEP button's file picker. */
export const choose = (page: Page, file: string) => sourceCard(page).locator('input[type="file"]').setInputFiles(file);

/**
 * Opens the Infeed module of the workspace and starts building it. The Display card's switches
 * start as a new computer has them, but the floor grid is off unless `floorGrid`: the tests that
 * measure where the model is drawn look at every pixel the 3D view changes, and the grid would count.
 * The switches are saved on the computer the page is on: say which `helper` that is when it is not
 * the first one. The panels stand where a new computer has them too: Parts on the left, the rest on the right.
 */
export async function openAndBuild(page: Page, workspaceId: string, { floorGrid = false, helper = test.info().project.use.baseURL! }: { floorGrid?: boolean; helper?: string } = {}) {
  await ask(helper, "settings", { floorGrid, seeThrough: true, counters: { fps: false, draws: false, triangles: false }, panels: BOTH_SIDES, textSize: "small" });
  await page.goto(`/workspaces/${workspaceId}/modules/infeed`);
  await page.getByRole("main").getByRole("button", { name: "Start building" }).click();
  await expect(sourceCard(page).getByRole("button", { name: "Import STEP" })).toBeEnabled();
}

/**
 * Waits until the Model page shows the parts tree and the drawn 3D preview. It checks on every
 * frame, so a time measured around it is not rounded up to the next check.
 */
export async function shownOnModelPage(page: Page) {
  await page.waitForFunction(() => document.querySelector('[role="listitem"][aria-level]') && document.querySelector('[role="img"][data-state="ready"]'), null, { polling: "raf", timeout: 30_000 });
}

/**
 * Makes the page's 3D drawing name `renderer` as its graphics chip. The preview turns by itself
 * only on a real chip, and the CI computers have none, so a test picks the case it checks.
 */
export const reportGraphics = (page: Page, renderer: string) =>
  page.addInitScript((renderer) => {
    // RENDERER, and UNMASKED_RENDERER_WEBGL from WEBGL_debug_renderer_info.
    const names = new Set([0x1f01, 0x9246]);
    for (const context of [WebGLRenderingContext, WebGL2RenderingContext]) {
      const real = context.prototype.getParameter;
      context.prototype.getParameter = function (this: WebGLRenderingContext, name: number) {
        return names.has(name) ? renderer : real.call(this, name);
      } as typeof real;
    }
  }, renderer);

/** The 3D preview on the Model page. */
export const preview = (page: Page) => page.getByRole("img", { name: /^3D preview of/ });

/** Waits until a 3D view, such as `preview`, shows its model. */
export const viewReady = (view: Locator, timeout = 30_000) => expect(view).toHaveAttribute("data-state", "ready", { timeout });

/** The address of the 3D page of the Infeed module. */
export const modelUrl = (workspaceId: string) => `/workspaces/${workspaceId}/modules/infeed/model`;

/** Goes to the Model page and waits for the full model on it. The Overview has a preview too, so it waits for the page first. */
export async function openModelPage(page: Page) {
  await page.getByRole("link", { name: "Model" }).click();
  await page.waitForURL(/\/model$/);
  await expect(preview(page)).toHaveAttribute("data-detail", "full", { timeout: 30_000 });
}

/**
 * The box around what the preview draws, in pixels of the page: the pixels that change when its
 * canvas is hidden. The cards floating on the stage and the sidebar lying over it are hidden
 * for both pictures, so only the model and its shadow count, even where they cover it. Empty when
 * nothing is drawn.
 */
export async function drawnModel(page: Page): Promise<{ left: number; top: number; right: number; bottom: number } | null> {
  const box = preview(page);
  // Few questions to the page per look, since each waits for the 3D view: one script hides what
  // lies over the stage and gives where it is, each picture is of that part of the page, and the
  // last script shows again what was hidden, marked with `data-e2e-hidden`, and compares.
  const where = await box.evaluate((element) => {
    const layer = element.parentElement!;
    for (const other of [...[...layer.parentElement!.children].filter((other) => other !== layer), ...document.querySelectorAll('nav[aria-label="Main"]')]) {
      (other as HTMLElement).style.visibility = "hidden";
      other.setAttribute("data-e2e-hidden", "");
    }
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  });
  const shot = async () => (await page.screenshot({ clip: where, animations: "disabled" })).toString("base64");
  const withModel = await shot();
  await box.locator("canvas").evaluate((canvas) => {
    canvas.style.visibility = "hidden";
    canvas.setAttribute("data-e2e-hidden", "");
  });
  const without = await shot();
  const drawn = await page.evaluate(
    async ([a, b]) => {
      for (const hidden of document.querySelectorAll<HTMLElement>("[data-e2e-hidden]")) {
        hidden.style.visibility = "";
        hidden.removeAttribute("data-e2e-hidden");
      }
      const pixels = async (png: string) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext("2d")!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height);
      };
      const [shown, hidden] = await Promise.all([pixels(a), pixels(b)]);
      let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
      for (let i = 0; i < shown.data.length; i += 4) {
        const change = Math.abs(shown.data[i] - hidden.data[i]) + Math.abs(shown.data[i + 1] - hidden.data[i + 1]) + Math.abs(shown.data[i + 2] - hidden.data[i + 2]);
        // The stage's light grey is close to the test machine's flat grey, so a small change counts.
        if (change > 12) {
          const x = (i / 4) % shown.width;
          const y = Math.floor(i / 4 / shown.width);
          [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)];
        }
      }
      return right < 0 ? null : { left: left / shown.width, top: top / shown.height, right: right / shown.width, bottom: bottom / shown.height };
    },
    [withModel, without],
  );
  return drawn && { left: where.x + drawn.left * where.width, top: where.y + drawn.top * where.height, right: where.x + drawn.right * where.width, bottom: where.y + drawn.bottom * where.height };
}

export type Drawn = NonNullable<Awaited<ReturnType<typeof drawnModel>>>;

/** How far apart two boxes are at their farthest edge, in pixels. */
export const drift = (a: Drawn, b: Drawn) => Math.max(...(["left", "top", "right", "bottom"] as const).map((edge) => Math.abs(a[edge] - b[edge])));

/** What `read` gives once two reads 150 ms apart are the `same`. `first` is a read just made, if any. */
async function standStill<T>(page: Page, read: () => Promise<T | null>, same: (a: T, b: T) => boolean, what: string, first?: T): Promise<T> {
  let last = first ?? (await read());
  for (let look = 0; look < 50; look++) {
    await page.waitForTimeout(150);
    const next = await read();
    if (last && next && same(last, next)) return next;
    last = next;
  }
  throw new Error(`${what} never stood still.`);
}

/**
 * The box around the drawn model once it stands still, such as after the camera's glide ends.
 * `first` is a box just measured, if any: it counts as the first look.
 */
export const stillModel = (page: Page, first?: Drawn): Promise<Drawn> => standStill(page, () => drawnModel(page), (a, b) => drift(a, b) < 1, "The model", first);

/**
 * The box around the drawn model once it stands still somewhere else than at `from`, such as after a key that turns the view.
 * Without a graphics chip the view rests up to half a second after each picture, so right after a key two looks may
 * both see the picture from before it, and `stillModel` would take that one.
 */
export async function movedModel(page: Page, from: Drawn): Promise<Drawn> {
  let now = from;
  await expect(async () => expect(drift((now = await stillModel(page)), from)).toBeGreaterThan(20)).toPass({ timeout: 15_000 });
  return now;
}

/** Where `element` is on the page once it stands still, such as after a card's glide ends. */
export const stillBox = (element: Locator) =>
  standStill(element.page(), () => element.boundingBox(), (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height, "The box");

/** Counts every task that holds the page for more than 50 ms, from the page's first moment. */
export const watchLongTasks = (page: Page) =>
  page.addInitScript(() => {
    const tasks: number[] = [];
    Object.assign(window, { longTasks: tasks });
    new PerformanceObserver((list) => tasks.push(...list.getEntries().map((entry) => Math.round(entry.duration)))).observe({ type: "longtask", buffered: true });
  });
/** The long tasks since the last call, in ms. */
export const longTasks = (page: Page) => page.evaluate(() => (window as unknown as { longTasks: number[] }).longTasks.splice(0));

/** The middle value of some measured times. */
export const middle = (times: number[]) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];

/** Imports `file` into a fresh workspace, because the same file is never imported twice, and says when the import ended. */
export async function importFresh(page: Page, baseURL: string, parent: string, file: string) {
  const workspace = await makeLine(baseURL, parent);
  await openAndBuild(page, workspace.id, { helper: baseURL });
  const chosen = Date.now();
  await choose(page, file);
  await expect(page.getByText("Imported as rev01")).toBeVisible({ timeout: 150_000 });
  return { workspace, chosen, imported: Date.now() };
}

/**
 * Stops building from the builder's chip, on a module with changes no version keeps: the dialog
 * asks first, and this stops without saving one.
 */
export async function stopWithoutSaving(page: Page) {
  await page.getByRole("main").getByRole("button", { name: /^Building:/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Stop building" }).click();
  await page.getByRole("dialog", { name: "Save a version before you stop?" }).getByRole("button", { name: "Don't save" }).click();
}

/**
 * Lets the helper do what the page asks of it at `url`, but keeps its answer back until `answer` is called, as a slow
 * shared folder does. `asked` ends once the helper has done it. Reads go through as they are.
 */
export async function heldAnswer(page: Page, url: string): Promise<{ asked: Promise<void>; answer: () => void }> {
  const asked = Promise.withResolvers<void>();
  const answered = Promise.withResolvers<void>();
  await page.route(url, async (route) => {
    if (route.request().method() === "GET") return route.fallback();
    const response = await route.fetch();
    asked.resolve();
    await answered.promise;
    await route.fulfill({ response });
  });
  return { asked: asked.promise, answer: answered.resolve };
}

/** Whether the page leaves a right-click here to the system. The desktop app then opens the system's own menu (`field-menu.cjs`). */
export const leftToSystem = (place: Locator) => place.evaluate((element) => element.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
