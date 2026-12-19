// Starts the bundled helper the way the desktop app does, with Electron as its Node, and opens the
// main pages and helper routes. Fails with what the helper said when any of them breaks, so a broken
// bundle stops the build instead of reaching someone's computer. Checks .cache/bundle, or the bundle
// folder given, such as the one inside the packed app.
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import electron from "electron";

const bundle = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, ".cache", "bundle"));
const port = 3219;
const pages = ["/", "/settings/ai", "/api/provider", "/api/workspaces"];

let said = "";
const helper = spawn(electron, [path.join(bundle, "web", "apps", "web", "server.js")], {
  env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", PORT: String(port), HOSTNAME: "127.0.0.1" },
  stdio: ["ignore", "pipe", "pipe"],
});
helper.stdout.on("data", (chunk) => (said += chunk));
helper.stderr.on("data", (chunk) => (said += chunk));

const failed = [];
try {
  await waitForHelper();
  for (const page of pages) {
    const answer = await fetch(`http://127.0.0.1:${port}${page}`);
    if (answer.status >= 500) failed.push(`${page}: ${answer.status}`);
  }
} catch (error) {
  failed.push(error.message);
} finally {
  helper.kill();
}

if (failed.length > 0 || /Error:/.test(said)) {
  // The packages with native code, the usual cause: each needs its own one for this computer.
  const native = readdirSync(path.join(bundle, "web", "node_modules", "@napi-rs")).join(", ");
  console.error(`The bundled helper broke:\n${failed.join("\n")}\n\nIn the bundle under @napi-rs: ${native}\n\nWhat it said:\n${said}`);
  process.exit(1);
}
console.log(`The bundled helper works: ${pages.join(", ")} answer.`);

async function waitForHelper() {
  for (let tries = 0; tries < 120; tries++) {
    if (helper.exitCode !== null) throw new Error(`The helper stopped (exit code ${helper.exitCode}).`);
    try {
      await fetch(`http://127.0.0.1:${port}/`);
      return;
    } catch {}
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error("The helper did not answer within a minute.");
}
