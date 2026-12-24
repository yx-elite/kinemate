import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { inDesktopApp } from "./desktop-app";

test("home page opens", { tag: ["@home"] }, async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Kinemate");
});

test("an address with no page says so inside the app, with the way back, and leaves room for the desktop app's row", { tag: ["@home", "@settings", "@desktop"] }, async ({ page }) => {
  await inDesktopApp(page);
  for (const address of ["/nothing/here", "/settings/nothing"]) {
    // The page comes whole from the server: drawn in the browser, <html> would lose what the first script says on it.
    expect(await (await page.goto(address))!.text(), address).toContain("There is no page here</h2>");
    await expect(page.getByRole("heading", { name: "There is no page here" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-desktop", "darwin");
    await page.getByRole("button", { name: "Back to all workspaces" }).click();
    await expect(page).toHaveURL("/");
  }
  expect((await page.request.get("/nothing/here")).status()).toBe(404);

  // A phone held sideways: the bar at the top never covers the card.
  await page.setViewportSize({ width: 568, height: 300 });
  await page.goto("/nothing/here");
  const [bar, card] = [await page.getByRole("banner").boundingBox(), await page.getByRole("alert").filter({ hasText: "There is no page here" }).boundingBox()];
  expect(card!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height);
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
