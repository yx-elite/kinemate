// Runs only the browser tests your changes can touch: the tests of every area a changed file belongs
// to (see e2e/areas.mts), and every test file you changed yourself. Never the @local tests.
// Usage: pnpm e2e:changed, or pnpm e2e:changed --area chat,settings to pick the areas by hand. Other
// arguments go to Playwright. See docs/manual-testing.md.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AREAS, areasOf, type Area } from "../e2e/areas.mts";

const BASE = "origin/main";
const web = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const e2e = path.join(web, "e2e");

function git(args: string[]): string[] {
  const { status, stdout, stderr, error } = spawnSync("git", args, { cwd: web, encoding: "utf8" });
  if (error || status !== 0) {
    console.error(`git ${args.join(" ")} failed: ${error?.message ?? stderr.trim()}`);
    console.error(`Run "git fetch origin" first, so ${BASE} is there.`);
    process.exit(1);
  }
  return stdout.split("\n").map((line) => line.trim()).filter(Boolean);
}

/** The files changed on this branch since it left origin/main, committed or not, new ones too. */
function changedFiles(): string[] {
  const committed = git(["diff", "--name-only", `${BASE}...HEAD`]);
  const uncommitted = git(["diff", "--name-only", "HEAD"]);
  const fresh = git(["ls-files", "--others", "--exclude-standard", "--full-name", ":/"]);
  return [...new Set([...committed, ...uncommitted, ...fresh])].sort();
}

/** The areas you named with --area, and what is left for Playwright. */
function readArgs(args: string[]): { picked: Area[] | undefined; rest: string[] } {
  const at = args.findIndex((arg) => arg === "--area" || arg.startsWith("--area="));
  if (at === -1) return { picked: undefined, rest: args };
  const value = args[at].startsWith("--area=") ? args[at].slice("--area=".length) : args[at + 1] ?? "";
  const rest = args.filter((_, i) => i !== at && !(i === at + 1 && args[at] === "--area"));
  const picked = value.split(",").map((name) => `@${name.trim().replace(/^@/, "")}`).filter((name) => name !== "@");
  const unknown = picked.filter((name) => !(name in AREAS));
  if (picked.length === 0 || unknown.length > 0) {
    console.error(`No such area: ${unknown.join(", ") || "(none given)"}. The areas: ${Object.keys(AREAS).join(", ")}.`);
    process.exit(1);
  }
  return { picked: picked as Area[], rest };
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const { picked, rest } = readArgs(process.argv.slice(2).filter((arg) => arg !== "--"));

let areas: Set<Area>;
let testFiles: string[] = [];
if (picked) {
  areas = new Set(picked);
  console.log(`Areas you picked: ${picked.join(", ")}.`);
} else {
  const files = changedFiles();
  const why = new Map<Area, string[]>();
  const shared: string[] = [];
  for (const file of files) {
    const found = areasOf(file);
    if (found === "all") shared.push(file);
    else for (const area of found) why.set(area, [...(why.get(area) ?? []), file]);
  }
  // A test file you changed runs whole, by its name. One you deleted has nothing left to run.
  testFiles = files
    .filter((file) => file.startsWith("apps/web/e2e/") && file.endsWith(".spec.ts"))
    .map((file) => path.relative(e2e, path.join(web, "..", "..", file)).split(path.sep).join("/"))
    .filter((file) => existsSync(path.join(e2e, file)));

  const list = (names: string[]) => (names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", "));
  console.log(`${files.length} files changed against ${BASE}.`);
  if (shared.length > 0) {
    areas = new Set(Object.keys(AREAS) as Area[]);
    console.log(`All areas, because every page shares ${list(shared)}.`);
  } else {
    areas = new Set(why.keys());
    for (const [area, because] of why) console.log(`${area}: ${list(because)}`);
  }
  if (testFiles.length > 0) console.log(`Changed test files: ${list(testFiles)}`);
}

if (areas.size === 0 && testFiles.length === 0) {
  console.log("No change touches a browser test, so nothing runs. CI still runs every test on the pull request.");
  process.exit(0);
}

const all = areas.size === Object.keys(AREAS).length;
// Playwright matches --grep against the file name, the title and the tags of each test.
const grep = all ? [] : ["--grep", [...[...areas].map((area) => `${escape(area)}\\b`), ...testFiles.map((file) => `(^|[ /])${escape(file)}`)].join("|")];
console.log(all ? "Running every browser test but the @local ones." : `Running the browser tests of ${[...areas].join(", ") || "no area"}${testFiles.length > 0 ? ", and the changed test files" : ""}.`);

const cli = createRequire(path.join(web, "package.json")).resolve("@playwright/test/cli");
const { status, error } = spawnSync(process.execPath, [cli, "test", ...grep, "--grep-invert", "@local", "--pass-with-no-tests", ...rest], { cwd: web, stdio: "inherit" });
if (error) throw error;
process.exit(status ?? 1);
