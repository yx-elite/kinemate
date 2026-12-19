const { app, BrowserWindow } = require("electron");
const { spawn } = require("node:child_process");
const path = require("node:path");

// The web app sits next to this folder: apps/web.
const web = path.join(__dirname, "..", "web");
const next = path.join(web, "node_modules", "next", "dist", "bin", "next");
const url = "http://127.0.0.1:3210";
let server;

// Ask the app every half second until it answers, for up to one minute.
async function waitFor(address) {
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(address);
      return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Kinemate did not start");
}

app.whenReady().then(async () => {
  // Start the built web app, the same as "pnpm start" in apps/web.
  server = spawn("node", [next, "start", "-H", "127.0.0.1", "-p", "3210"], {
    cwd: web,
    stdio: "inherit",
  });
  await waitFor(url);
  new BrowserWindow({ width: 1400, height: 900 }).loadURL(url);
});

// Closing the window quits the app and stops the web app with it.
app.on("window-all-closed", () => app.quit());
app.on("quit", () => server?.kill());
