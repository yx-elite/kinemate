// Checks the desktop app's bundle the way the app runs it, so a broken one stops the build instead of
// reaching someone's computer:
//   1. every native file loads, with the system's own error when one doesn't;
//   2. the helper starts, with Electron as its Node, and the main pages and helper routes answer;
//   3. the private Python imports every module of the worker and the tool box;
//   4. a STEP file becomes a 3D model: the private Python processes the test conveyor and the packer
//      packs it. Only when the test conveyor was built (the private Python's build does that).
// With no arguments it checks .cache/bundle with the Electron of this folder. Give a bundle folder and
// a program to check a packed or installed app: node check-app.mjs <bundle> <Kinemate program>.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ALONE, CONVEYOR, EVERY_MODULE, processConveyor } from "./python-modules.mjs";

const bundle = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, ".cache", "bundle"));
const program = process.argv[3] ? path.resolve(process.argv[3]) : (await import("electron")).default;
const asNode = { ...process.env, ELECTRON_RUN_AS_NODE: "1" };
const web = path.join(bundle, "web");
const port = 3219;
const pages = ["/", "/settings/ai", "/api/provider", "/api/workspaces"];
const problems = [];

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

// 2. The helper.
let said = "";
const helper = spawn(program, [path.join(web, "apps", "web", "server.js")], {
  env: { ...asNode, PORT: String(port), HOSTNAME: "127.0.0.1" },
  stdio: ["ignore", "pipe", "pipe"],
});
helper.stdout.on("data", (chunk) => (said += chunk));
helper.stderr.on("data", (chunk) => (said += chunk));
try {
  await waitForHelper();
  for (const page of pages) {
    const answer = await fetch(`http://127.0.0.1:${port}${page}`);
    if (answer.status >= 500) problems.push(`${page} answered ${answer.status}.`);
  }
} catch (error) {
  problems.push(error.message);
} finally {
  helper.kill();
}
if (/Error:/.test(said)) problems.push(`The helper said:\n${said}`);

// 3. The private Python, cut off from everything but itself.
const python = path.join(bundle, "python", process.platform === "win32" ? "python.exe" : "bin/python3");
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

if (problems.length > 0) {
  console.error(`The desktop app's bundle is broken (${bundle}):\n\n${problems.join("\n\n")}`);
  process.exit(1);
}
console.log(`The bundle works: ${natives.length + speech.length} native files load, ${pages.join(", ")} answer${existsSync(python) ? ", the private Python imports every module" : ""}${packs ? ", the test conveyor becomes a 3D model" : ""}.`);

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
