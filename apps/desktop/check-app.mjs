// Checks the desktop app's bundle the way the app runs it, so a broken one stops the build instead of
// reaching someone's computer:
//   1. every native file loads, with the system's own error when one doesn't, and so do the app's own texts;
//   2. the helper starts as the app starts it, with Electron as its Node; the main pages and helper
//      routes answer; it quits when asked, and on its own when the app is ended by force;
//   3. the private Python imports every module of the worker and the tool box;
//   4. a STEP file becomes a 3D model: the private Python processes the test conveyor and the packer
//      packs it. Only when the test conveyor was built (the private Python's build does that);
//   5. a packed app has the licences of everything in it beside the bundle;
//   6. none of this changed a file of the bundle, and a signed Mac app still has a valid signature.
// With no arguments it checks .cache/bundle with the Electron of this folder. Give a bundle folder and
// a program to check a packed or installed app: node check-app.mjs <bundle> <Kinemate program>.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { ALONE, CONVEYOR, EVERY_MODULE, processConveyor, pythonIn } from "./python-check.mjs";

const bundle = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, ".cache", "bundle"));
const program = process.argv[3] ? path.resolve(process.argv[3]) : (await import("electron")).default;
const asNode = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
const web = path.join(bundle, "web");
const port = 3219;
// The icon is an answer that Next.js keeps on disk unless it is told not to.
const pages = ["/", "/settings/ai", "/brand", "/icon.svg", "/api/provider", "/api/workspaces"];
const problems = [];
const before = fingerprints();
const sealed = signatureHolds();

// 1. Native files. A .node file loads with require; the speech library loads through koffi.
const files = readdirSync(web, { recursive: true }).map((file) => path.join(web, file));
const natives = files.filter((file) => file.endsWith(".node"));
const speech = files.filter((file) => /^(?:transcribe\.dll|libtranscribe\.(?:dylib|so))$/.test(path.basename(file)));
const loadAll = `
  const failed = [];
  const attempt = (file, load) => { try { load(); } catch (error) { failed.push(file + ": " + error.message); } };
  for (const file of ${JSON.stringify(natives)}) attempt(file, () => require(file));
  const koffi = require(${JSON.stringify(path.join(web, "node_modules", "koffi"))});
  for (const file of ${JSON.stringify(speech)}) attempt(file, () => koffi.load(file));
  if (failed.length > 0) { console.error(failed.join("\\n")); process.exit(1); }
`;
try {
  execFileSync(program, ["-e", loadAll], { env: asNode, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
} catch (error) {
  problems.push(`Native files that don't load:\n${error.stderr || error.message}`);
}

// The app's own texts, which it needs before it can show anything.
try {
  const { inEnglish, say } = createRequire(import.meta.url)(path.join(bundle, "words.cjs"));
  if (inEnglish(say("desktop.menu.quit")) !== "Quit Kinemate") throw new Error("They hold no text for the menu.");
} catch (error) {
  problems.push(`The app's own texts don't load:\n${error.message}`);
}

// 2. The helper, started the way the app starts it, answers and quits when asked.
const helperArgs = [path.join(bundle, "helper.cjs"), path.join(web, "apps", "web", "server.js")];
const helperEnv = { ...asNode, HOSTNAME: "127.0.0.1" };
let said = "";
const helper = spawn(program, helperArgs, { env: { ...helperEnv, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe", "ipc"] });
helper.stdout.on("data", (chunk) => (said += chunk));
helper.stderr.on("data", (chunk) => (said += chunk));
try {
  await waitForHelper(helper, port);
  for (const page of pages) {
    const answer = await fetch(`http://127.0.0.1:${port}${page}`);
    if (answer.status >= 500) problems.push(`${page} answered ${answer.status}.`);
  }
  const quit = once(helper, "exit");
  helper.send("quit");
  if (!(await within(quit, 8000))) problems.push("The helper did not quit when the app asked it to.");
} catch (error) {
  problems.push(error.message);
} finally {
  helper.kill();
}
if (/Error:/.test(said)) problems.push(`The helper said:\n${said}`);

// The app ends by force, as Task Manager or Force Quit end it: its helper quits on its own.
const app = spawn(
  program,
  [
    "-e",
    `const helper = require("node:child_process").spawn(process.execPath, ${JSON.stringify(helperArgs)}, { stdio: ["ignore", "ignore", "ignore", "ipc"] });
     console.log(helper.pid);
     setInterval(() => {}, 1000);`,
  ],
  { env: { ...helperEnv, PORT: String(port + 1) }, stdio: ["ignore", "pipe", "inherit"] },
);
try {
  const [line] = await once(app.stdout, "data");
  const orphan = Number(String(line).trim());
  await waitForHelper(app, port + 1);
  app.kill("SIGKILL");
  if (!(await within(gone(orphan), 15_000))) {
    problems.push("The helper kept running after its app was ended by force.");
    process.kill(orphan, "SIGKILL");
  }
} catch (error) {
  problems.push(`Ending the app by force: ${error.message}`);
} finally {
  app.kill("SIGKILL");
}

// 3. The private Python, cut off from everything but itself.
const python = pythonIn(bundle);
if (existsSync(python)) {
  try {
    execFileSync(python, ["-I", "-c", EVERY_MODULE], ALONE);
  } catch (error) {
    problems.push(`The private Python can't import its modules:\n${error.stderr || error.message}`);
  }
}

// 4. A STEP file all the way to the files the 3D view opens.
const packs = existsSync(python) && existsSync(CONVEYOR);
if (packs) {
  let job;
  try {
    job = processConveyor(python);
    const request = { format: 1, job: "pack", raws: [path.join(job, "raw.glb")], out: path.join(job, "packed") };
    writeFileSync(path.join(job, "request.json"), JSON.stringify(request));
    execFileSync(program, [path.join(bundle, "pack.mjs"), job], { env: asNode, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    if (!existsSync(path.join(job, "packed.json"))) throw new Error("The packer ended without a packed model.");
  } catch (error) {
    problems.push(`The test conveyor did not become a 3D model:\n${error.stderr || error.message}`);
  } finally {
    if (job) rmSync(job, { recursive: true, force: true });
  }
}

// 5. The licences, in a packed or installed app: the bundle alone has none yet.
if (process.argv[3]) {
  const notices = path.join(bundle, "..", "ThirdPartyNotices.txt");
  const text = existsSync(notices) ? readFileSync(notices, "utf8") : "";
  const missing = ["Open CASCADE Technology", "FreeImage", "react", "three", "electron-updater", "numpy", "Python", "@fontsource-variable/geist"].filter((name) => !text.includes(`\n  ${name} `));
  if (missing.length > 0) problems.push(`${notices} ${text ? `does not name ${missing.join(", ")}` : "is missing or empty"}.`);
  // Electron's own, which the notices point to: beside the bundle on a Mac, beside the program on Windows.
  for (const file of ["LICENSE.electron.txt", "LICENSES.chromium.html"]) if (![bundle, program].some((place) => existsSync(path.join(path.dirname(place), file)))) problems.push(`${file} is missing.`);
}

// 6. The app as it was: a file written into it breaks a Mac app's signature, and macOS then refuses to open it.
const after = fingerprints();
const changed = [...new Set([...before.keys(), ...after.keys()])].filter((file) => before.get(file) !== after.get(file));
if (changed.length > 0) problems.push(`Running the app changed its own files:\n${changed.join("\n")}`);
if (sealed && !signatureHolds()) problems.push("Running the app broke its signature.");

if (problems.length > 0) {
  console.error(`The desktop app's bundle is broken (${bundle}):\n\n${problems.join("\n\n")}`);
  process.exit(1);
}
console.log(`The bundle works: ${natives.length + speech.length} native files load, ${pages.join(", ")} answer, the helper quits when asked and when its app is gone${existsSync(python) ? ", the private Python imports every module" : ""}${packs ? ", the test conveyor becomes a 3D model" : ""}, no file of it changed${sealed ? ", the signature still holds" : ""}.`);

/** Everything in the bundle by its path, each file with a hash of what it holds. */
function fingerprints() {
  const all = readdirSync(bundle, { recursive: true, withFileTypes: true });
  return new Map(
    all.map((entry) => {
      const file = path.join(entry.parentPath, entry.name);
      return [path.relative(bundle, file), entry.isFile() ? createHash("sha256").update(readFileSync(file)).digest("hex") : "not a file"];
    }),
  );
}

/** Whether the Mac app around the bundle has a valid signature. Never for a bundle alone or an unsigned app. */
function signatureHolds() {
  const app = path.join(bundle, "..", "..", "..");
  if (process.platform !== "darwin" || !app.endsWith(".app")) return false;
  return spawnSync("codesign", ["--verify", "--deep", "--strict", app]).status === 0;
}

// Asks the helper at this port every half second until it answers. Fails when `child` stops first.
async function waitForHelper(child, at) {
  for (let tries = 0; tries < 120; tries++) {
    if (child.exitCode !== null) throw new Error(`The helper stopped (exit code ${child.exitCode}).`);
    try {
      await fetch(`http://127.0.0.1:${at}/`);
      return;
    } catch {}
    await sleep(500);
  }
  throw new Error("The helper did not answer within a minute.");
}

/** Whether `promise` settles within `ms`. */
async function within(promise, ms) {
  return Promise.race([promise.then(() => true), sleep(ms).then(() => false)]);
}

/** Settles once no program has this process id. */
async function gone(pid) {
  for (;;) {
    try {
      process.kill(pid, 0);
    } catch {
      return;
    }
    await sleep(250);
  }
}
