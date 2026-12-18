import { expect, test } from "@playwright/test";

test("home page opens", { tag: ["@home"] }, async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Kinemate");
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
