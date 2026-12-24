// Proves an installed app updates itself: it finds a newer version, downloads it, and installs it
// when it quits. The newer version is the same installer, offered under a higher version number from
// a folder on this computer, so the check needs no second build and no GitHub release.
//
//   node check-update.mjs <folder with the installer and latest.yml> <installed Kinemate program>
//
// GitHub's Windows computer runs it after installing the app. macOS takes updates only for a signed
// app, so a Mac run needs a signed build.
import { execFileSync, spawn } from "node:child_process";
import { createReadStream, existsSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [dist, program] = process.argv.slice(2).map((p) => path.resolve(p));
const windows = process.platform === "win32";
const feedFile = windows ? "latest.yml" : "latest-mac.yml";
const logFile = windows ? path.join(process.env.APPDATA, "Kinemate", "logs", "updates.log") : path.join(homedir(), "Library", "Logs", "Kinemate", "updates.log");
// The app writes this file as its start screen makes way for the app's own window.
const startedFile = path.join(windows ? process.env.APPDATA : path.join(homedir(), "Library", "Application Support"), "Kinemate", "start-times.json");

// The feed says the files are a version newer than the one installed.
const feed = readFileSync(path.join(dist, feedFile), "utf8").replace(/^version: (\d+)\.(\d+)\.(\d+)/m, (_, a, b, c) => `version: ${a}.${b}.${Number(c) + 1}`);
const server = createServer((request, response) => {
  const name = decodeURIComponent(new URL(request.url, "http://x").pathname.slice(1));
  if (name === feedFile) return response.end(feed);
  const file = path.join(dist, path.basename(name));
  if (!existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, { "content-length": statSync(file).size });
  createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

for (const file of [logFile, startedFile]) rmSync(file, { force: true });
// The installer writes the program anew, so it becomes another file. Its time can't tell: the
// installer keeps the time the file had when it was built.
const fileId = () => (existsSync(program) ? statSync(program, { bigint: true }).ino : undefined);
const before = fileId();
const app = spawn(program, [], { env: { ...process.env, KINEMATE_UPDATE_FEED: `http://127.0.0.1:${server.address().port}` }, stdio: "ignore" });
const log = () => (existsSync(logFile) ? readFileSync(logFile, "utf8") : "");

try {
  await within(5 * 60_000, () => /is ready to install/.test(log()), "The app did not download the update");
  await within(5 * 60_000, () => existsSync(startedFile), "The app did not show its window");
  // The start screen lies over the window while it fades. Closing it then closes only the start screen.
  await sleep(2_000);
  quit(app);
  await within(60_000, () => app.exitCode !== null || app.signalCode !== null, "The app did not quit");
  await within(5 * 60_000, () => fileId() !== undefined && fileId() !== before, "The app quit but did not install the update");
  console.log("The app updates itself: it found the newer version, downloaded it, and installed it when it quit.");
} catch (error) {
  console.error(`${error.message}. What the updater said:\n${log()}`);
  process.exitCode = 1;
} finally {
  if (app.exitCode === null && app.signalCode === null) app.kill();
  server.close();
}

// Closes the window, as a person does, so the app quits the normal way.
function quit(child) {
  if (!windows) return child.kill("SIGTERM");
  execFileSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${child.pid}).CloseMainWindow() | Out-Null`]);
}

async function within(ms, done, failure) {
  const until = Date.now() + ms;
  while (!done()) {
    if (Date.now() > until) throw new Error(failure);
    await sleep(1_000);
  }
}
