// Runs the built app twice, as Engineer A and Engineer B on two pretend computers, for testing teamwork by hand.
// Usage: pnpm build, then pnpm two-people. Keys close, crash and restart each one. See docs/manual-testing.md.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = path.join(web, "..", "..", ".cache", "manual-test");
const next = createRequire(path.join(web, "package.json")).resolve("next/dist/bin/next");
/** How long a gentle close may take before it counts as stuck. The app waits up to 3 s to free its locks. */
const CLOSE_WAIT = 10_000;

if (!existsSync(path.join(web, ".next", "BUILD_ID"))) {
  console.error("No build found. Run `pnpm build` first.");
  process.exit(1);
}

const people = [
  { key: "a", user: "Engineer A", computer: "Computer A", port: 3301, folder: "engineer-a" },
  { key: "b", user: "Engineer B", computer: "Computer B", port: 3302, folder: "engineer-b" },
].map((person) => ({ ...person, child: undefined }));
/** Apps asked to close gently, so their exit is expected. */
const closing = new WeakSet();

function start(person) {
  const home = path.join(data, person.folder);
  mkdirSync(home, { recursive: true });
  const child = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "--port", String(person.port)], {
    cwd: web,
    // The IPC channel lets this script ask the app to quit politely, on Windows too.
    stdio: ["ignore", "ignore", "inherit", "ipc"],
    env: { ...process.env, KINEMATE_HOME: home, KINEMATE_USER: person.user, KINEMATE_COMPUTER: person.computer },
  });
  person.child = child;
  child.once("exit", () => {
    if (person.child !== child) return;
    person.child = undefined;
    // Not closed or crashed by a key, such as when its port is taken.
    if (!child.killed && !closing.has(child)) say(`${person.user} stopped on its own. Press ${person.key} to start them again.`);
  });
  say(`${person.user} started: http://127.0.0.1:${person.port}`);
}

/** Like quitting the app: it frees its locks first, so the other person can build at once. */
function close(person) {
  const { child } = person;
  if (!child) return Promise.resolve();
  say(`${person.user}: closing…`);
  closing.add(child);
  const exited = new Promise((resolve) => child.once("exit", resolve));
  // Not connected when it is already on its way out, such as after Ctrl+C reached it too.
  if (child.connected) child.send("quit", () => undefined);
  let stuck = false;
  const timer = setTimeout(() => {
    stuck = true;
    child.kill("SIGKILL");
  }, CLOSE_WAIT);
  return exited.then(() => {
    clearTimeout(timer);
    say(stuck ? `${person.user} didn't close in time, so it was ended like a crash.` : `${person.user} closed. Their locks are free.`);
  });
}

/** Like a crash or a power cut: the app ends at once and frees nothing. Its locks stay until someone takes them. */
function crash(person) {
  if (!person.child) return;
  person.child.kill("SIGKILL");
  say(`${person.user} crashed. Their locks stay, and their heartbeat stops.`);
}

function say(line) {
  console.log(line);
}

function help() {
  say("");
  say("Keys:");
  for (const { key, user } of people) say(`  ${key}  close ${user} gently, or start them again`);
  for (const { key, user } of people) say(`  ${key.toUpperCase()}  crash ${user} (Shift+${key})`);
  say("  q  close both and stop (Ctrl+C does the same)");
  say("");
}

let quitting = false;
async function quit() {
  if (quitting) return;
  quitting = true;
  await Promise.all(people.map(close));
  process.exit(0);
}

mkdirSync(path.join(data, "shared"), { recursive: true });
people.forEach(start);
say(`Put shared workspaces in ${path.join(data, "shared")}`);

process.on("SIGINT", quit);
process.on("SIGTERM", quit);
if (process.stdin.isTTY) {
  help();
  process.stdin.setRawMode(true);
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (key) => {
    if (key === "q" || key === "\u0003") return void quit();
    const gentle = people.find((person) => person.key === key);
    if (gentle) return void (gentle.child ? close(gentle) : start(gentle));
    const hard = people.find((person) => person.key.toUpperCase() === key);
    if (hard) crash(hard);
  });
} else {
  say("Keys need a terminal. Ctrl+C stops both.");
}
