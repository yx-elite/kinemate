import { mkdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { testWorkspaces } from "../playwright.config";
import { inDesktopApp } from "./desktop-app";
import { makeLine } from "./helpers";

test("home page opens", { tag: ["@home"] }, async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Kinemate");
});

test("an address with no page says so inside the app, with the way back, and leaves room for the desktop app's row", { tag: ["@home", "@settings", "@desktop"] }, async ({ page }) => {
  await inDesktopApp(page);
  for (const address of ["/nothing/here", "/settings/nothing"]) {
    // The page comes whole from the server: drawn in the browser, <html> would lose what the first script says on it.
    expect(await (await page.goto(address))!.text(), address).toContain("Page not found</h2>");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-desktop", "darwin");
    await page.getByRole("button", { name: "Back to all workspaces" }).click();
    await expect(page).toHaveURL("/");
  }
  expect((await page.request.get("/nothing/here")).status()).toBe(404);

  // A phone held sideways: the bar at the top never covers the card.
  await page.setViewportSize({ width: 568, height: 300 });
  await page.goto("/nothing/here");
  const [bar, card] = [await page.getByRole("banner").boundingBox(), await page.getByRole("alert").filter({ hasText: "Page not found" }).boundingBox()];
  expect(card!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height);
});

test("on a phone the side panel is a drawer that keeps the keyboard, and Escape shuts it", { tag: ["@home", "@settings"] }, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/settings/appearance");
  const open = page.getByRole("button", { name: "Open panel" });
  const drawer = page.getByRole("dialog", { name: "Side panel" });
  await open.click();
  await expect(drawer).toBeVisible();
  // More often than there are rows in it, so the keyboard would have left it.
  for (let press = 0; press < 20; press++) {
    await page.keyboard.press("Tab");
    await expect(drawer.locator(":focus"), `after ${press + 1} times Tab`).toHaveCount(1);
  }
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(open).toBeFocused();

  // So do another page, a click beside it, and a window made wider, where the sidebar stands.
  await open.click();
  await drawer.getByRole("link", { name: "AI settings", exact: true }).click();
  await expect(page).toHaveURL("/settings/ai");
  await expect(drawer).toBeHidden();
  await open.click();
  await expect(drawer).toBeVisible();
  await page.mouse.click(370, 400);
  await expect(drawer).toBeHidden();
  await open.click();
  await expect(drawer).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(drawer).toBeHidden();
  // Back at a phone's width it stays shut: an open one would lie over the button.
  await page.setViewportSize({ width: 390, height: 844 });
  await open.click();
  await expect(drawer).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("complementary", { name: "Side panel" }).getByRole("link", { name: "Appearance" }).click();
  await expect(page).toHaveURL("/settings/appearance");

  // A page with no list has no button for it. The row along the top leads on.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/nowhere");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Library" })).toBeVisible();
  await expect(open).toBeHidden();
});

test("on a phone the side panel shuts as you go from one page of a module to another, and doesn't slide with less motion", { tag: ["@model", "@motion"] }, async ({ page, baseURL }) => {
  const parent = path.join(testWorkspaces, "side-panel");
  const workspace = await makeLine(baseURL!, parent);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/workspaces/${workspace.id}/modules/infeed/model`);
  const drawer = page.getByRole("dialog", { name: "Side panel" });
  await page.getByRole("button", { name: "Open panel" }).click();
  await expect(drawer).toBeVisible();
  await expect.soft(drawer).toHaveCSS("transition-property", "none");
  // Only the end of the address changes.
  await drawer.getByRole("link", { name: "Motion", exact: true }).click();
  await expect(page).toHaveURL(/\/model\?view=motion$/);
  await expect(drawer).toBeHidden();
  await rm(parent, { recursive: true, force: true });
});

test("a page that fails while it is drawn says so in Kinemate's own words, keeps the desktop app's row, and opens again with Try again", { tag: ["@home", "@desktop", "@model"] }, async ({ page, baseURL }) => {
  const parent = path.join(testWorkspaces, "smoke");
  const workspace = await makeLine(baseURL!, parent);
  await inDesktopApp(page, { platform: "win32" });
  // A folder where a file belongs: the page can't read it, for a reason Kinemate has no words for.
  const look = path.join(workspace.path, "modules", "infeed", "look.json");
  await mkdir(look);
  for (const way of ["load", "link"] as const) {
    if (way === "load") await page.goto(`/workspaces/${workspace.id}/modules/infeed`);
    else {
      await page.goto(`/workspaces/${workspace.id}`);
      await page.getByRole("main").getByRole("link", { name: "Infeed", exact: true }).click();
    }
    const problem = page.getByRole("alert").filter({ hasText: "An unexpected error occurred." });
    await expect(problem, way).toBeVisible();
    const [row, card] = [await page.locator("[data-desktop-row]").boundingBox(), await problem.boundingBox()];
    expect(card!.y, way).toBeGreaterThanOrEqual(row!.y + row!.height);

    await rm(look, { recursive: true });
    await problem.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { name: "Infeed", exact: true }), way).toBeVisible();
    await expect(page.locator("html"), way).toHaveAttribute("data-desktop", "win32");
    await mkdir(look);
  }
  await rm(parent, { recursive: true, force: true });
});

// A web page can point its own name at 127.0.0.1 (DNS rebinding). Its requests reach this app, but
// still carry that name in Host. The home page alone would tell it your workspaces' names and folders.
test("the app answers only at its own address: pages, files and helper routes all refuse another name", { tag: ["@home"] }, async ({ request, baseURL }) => {
  const port = new URL(baseURL!).port;
  for (const path of ["/", "/settings", "/icon.svg", "/api/search"]) {
    expect((await request.get(path)).status(), `${path} at its own address`).toBe(200);
    expect((await request.get(path, { headers: { host: `localhost:${port}` } })).status(), `${path} as localhost`).toBe(200);
    for (const host of [`rebound.example:${port}`, "rebound.example", "127.0.0.1:4000"]) {
      expect((await request.get(path, { headers: { host } })).status(), `${path} as ${host}`).toBe(403);
    }
  }
});

// Hidden under buttons of its own, the app would take clicks as if they came from its own page.
test("another website can't show the app inside its own page", { tag: ["@home"] }, async ({ page, baseURL }) => {
  // To a browser, another port is another website.
  const website = createServer((_, response) => response.writeHead(200, { "content-type": "text/html" }).end(`<iframe src="${baseURL}/settings/ai"></iframe>`));
  await new Promise<void>((done) => website.listen(0, "127.0.0.1", done));
  try {
    await page.goto(`http://127.0.0.1:${(website.address() as AddressInfo).port}/`);
    // The browser puts its own error page there.
    await expect.poll(() => page.frames().at(-1)!.url()).toBe("chrome-error://chromewebdata/");
  } finally {
    website.closeAllConnections();
    website.close();
  }
  // Older browsers know only this one.
  expect((await page.request.get("/")).headers()["x-frame-options"]).toBe("SAMEORIGIN");
});
