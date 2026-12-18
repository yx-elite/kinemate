// Runs only the browser tests your changes can touch: the tests of every area a changed file belongs
// to (see e2e/areas.mts), every test file you changed yourself, and every test file that imports a
// helper you changed. Never the @local tests.
// Usage: pnpm e2e:changed, or pnpm e2e:changed --area chat,settings to pick the areas by hand. Other
// arguments go to Playwright. See docs/manual-testing.md.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AREAS, type Area } from "../e2e/areas.mts";
import { gitLists, pickTests, playwrightArgs, splitNames } from "./changed-tests.mts";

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
  return splitNames(stdout);
}

/** The files changed on this branch since it left origin/main, committed or not, new ones too. */
const changedFiles = (): string[] => [...new Set(gitLists(BASE).flatMap(git))].sort();

/** Every file in the browser test folder now, with its text. */
const e2eSources = (): Record<string, string> =>
  Object.fromEntries(readdirSync(e2e, { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => [entry.name, readFileSync(path.join(e2e, entry.name), "utf8")]));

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

const { picked, rest } = readArgs(process.argv.slice(2).filter((arg) => arg !== "--"));

let areas: Set<Area>;
let testFiles: string[] = [];
if (picked) {
  areas = new Set(picked);
  console.log(`Areas you picked: ${picked.join(", ")}.`);
} else {
  const files = changedFiles();
  // A test file you changed runs whole, by its name, and so does one that uses a helper you changed.
  const { why, shared, testFiles: picks } = pickTests(files, e2eSources());
  testFiles = picks;

  const list = (names: string[]) => (names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", "));
  console.log(`${files.length} files changed against ${BASE}.`);
  if (shared.length > 0) {
    areas = new Set(Object.keys(AREAS) as Area[]);
    console.log(`All areas, because every page shares ${list(shared)}.`);
  } else {
    areas = new Set(why.keys());
    for (const [area, because] of why) console.log(`${area}: ${list(because)}`);
  }
  if (testFiles.length > 0) console.log(`Test files you changed, or that use a helper you changed: ${list(testFiles)}`);
}

if (areas.size === 0 && testFiles.length === 0) {
  console.log("No change touches a browser test, so nothing runs. CI still runs every test on the pull request.");
  process.exit(0);
}

const all = areas.size === Object.keys(AREAS).length;
console.log(all ? "Running every browser test but the @local ones." : `Running the browser tests of ${[...areas].join(", ") || "no area"}${testFiles.length > 0 ? ", and the test files above" : ""}.`);

const cli = createRequire(path.join(web, "package.json")).resolve("@playwright/test/cli");
const { status, error } = spawnSync(process.execPath, [cli, ...playwrightArgs(areas, testFiles, rest)], { cwd: web, stdio: "inherit" });
if (error) throw error;
process.exit(status ?? 1);
