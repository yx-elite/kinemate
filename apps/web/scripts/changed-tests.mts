// The parts of `pnpm e2e:changed` that only work on text, so unit tests can check them: reading git's
// list of files, picking the browser tests a change can touch, and building Playwright's arguments.
import { AREAS, areasOf, type Area } from "../e2e/areas.mts";

/** Where the browser tests live, from the repo root. */
export const E2E = "apps/web/e2e/";

/**
 * The git commands that list the changed files against `base`, committed or not, new ones too.
 * `-z` keeps every name exactly as it is, with no quotes around a name in another script.
 * `--no-renames` lists a moved file at its old place and its new one, so both places count.
 */
export const gitLists = (base: string): string[][] => [
  ["diff", "--name-only", "-z", "--no-renames", `${base}...HEAD`],
  ["diff", "--name-only", "-z", "--no-renames", "HEAD"],
  ["ls-files", "-z", "--others", "--exclude-standard", "--full-name", ":/"],
];

/** The file names in git's `-z` output: split on the zero byte, never trimmed. */
export const splitNames = (output: string): string[] => output.split("\0").filter((name) => name !== "");

/** A browser test file, as Playwright finds it. */
export const isSpec = (file: string) => /\.spec\.tsx?$/.test(file);

/** The files in the browser test folder that `file` imports with `./`, such as `helpers.ts`. */
function importsOf(source: string, names: Set<string>): string[] {
  const found: string[] = [];
  for (const [, target] of source.matchAll(/(?:from|import)\s*\(?\s*["']\.\/([^"']+)["']/g)) {
    const name = [target, `${target}.ts`, `${target}.tsx`, `${target}.mts`].find((candidate) => names.has(candidate));
    if (name) found.push(name);
  }
  return found;
}

/** The test files that use `helper`, straight away or through other helpers. */
function testsUsing(helper: string, sources: Record<string, string>): string[] {
  const names = new Set(Object.keys(sources));
  const users = new Set<string>();
  const queue = [helper];
  while (queue.length > 0) {
    const used = queue.shift()!;
    for (const [name, source] of Object.entries(sources)) {
      if (users.has(name) || !importsOf(source, names).includes(used)) continue;
      users.add(name);
      queue.push(name);
    }
  }
  return [...users].filter(isSpec).sort();
}

export type Picked = {
  /** Each area a changed file belongs to, with the files that made it count. */
  why: Map<Area, string[]>;
  /** Changed files every page shares: they pick every area. */
  shared: string[];
  /** Test files to run whole, from the test folder: the ones you changed and the ones that use a helper you changed. */
  testFiles: string[];
};

/**
 * Picks the browser tests that `files` can touch. `files` are paths from the repo root; `sources`
 * holds every file in the browser test folder now, by its name there, with its text. A test file
 * runs whole by its name, unless you deleted it. A helper that test files import picks those files;
 * any other file picks the areas of `areasOf`.
 */
export function pickTests(files: string[], sources: Record<string, string>): Picked {
  const why = new Map<Area, string[]>();
  const shared: string[] = [];
  const testFiles = new Set<string>();
  for (const file of files) {
    const inE2e = file.startsWith(E2E) ? file.slice(E2E.length) : undefined;
    if (inE2e !== undefined && isSpec(inE2e)) {
      if (inE2e in sources) testFiles.add(inE2e);
      continue;
    }
    const users = inE2e === undefined ? [] : testsUsing(inE2e, sources);
    if (users.length > 0) {
      users.forEach((user) => testFiles.add(user));
      continue;
    }
    const found = areasOf(file);
    if (found === "all") shared.push(file);
    else for (const area of found) why.set(area, [...(why.get(area) ?? []), file]);
  }
  return { why, shared, testFiles: [...testFiles].sort() };
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Takes every `--grep-invert` (or `-G`) out of `args`, and gives back their patterns and the rest. */
function takeGrepInvert(args: string[]): { patterns: string[]; rest: string[] } {
  const patterns: string[] = [];
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--grep-invert" || arg === "-G") {
      if (args[i + 1] !== undefined) patterns.push(args[++i]);
    } else if (arg.startsWith("--grep-invert=")) patterns.push(arg.slice("--grep-invert=".length));
    else if (arg.startsWith("-G") && arg.length > 2) patterns.push(arg.slice(2).replace(/^=/, ""));
    else rest.push(arg);
  }
  return { patterns, rest };
}

/**
 * Playwright's arguments: a `--grep` for the areas and test files (none when every area runs), the
 * `@local` tests left out, and the rest you gave. Playwright keeps only the last `--grep-invert`, so
 * yours joins the `@local` one in a single pattern instead of replacing it.
 */
export function playwrightArgs(areas: Set<Area>, testFiles: string[], args: string[]): string[] {
  const all = areas.size === Object.keys(AREAS).length;
  // Playwright matches --grep against the file name, the title and the tags of each test.
  const pattern = [...[...areas].map((area) => `${escape(area)}\\b`), ...testFiles.map((file) => `(^|[ /])${escape(file)}`)].join("|");
  const grep = all ? [] : ["--grep", pattern];
  const { patterns, rest } = takeGrepInvert(args);
  const invert = ["@local", ...patterns.map((own) => `(?:${own})`)].join("|");
  return ["test", ...grep, "--grep-invert", invert, "--pass-with-no-tests", ...rest];
}
