// Fails when a browser test has no area tag, or a tag that is no area, so `pnpm e2e:changed` never
// leaves a test out. Run by `pnpm lint`. The areas live in e2e/areas.mts.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AREAS, OTHER_TAGS } from "../e2e/areas.mts";

type Spec = { title: string; file: string; line: number; tags: string[] };
type Suite = { specs?: Spec[]; suites?: Suite[] };

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const cli = createRequire(path.join(web, "package.json")).resolve("@playwright/test/cli");

const listed = spawnSync(process.execPath, [cli, "test", "--list", "--reporter=json"], { cwd: web, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
if (listed.status !== 0) {
  console.error(listed.stdout, listed.stderr);
  throw new Error("Playwright could not list the browser tests.");
}
const report = JSON.parse(listed.stdout) as { suites: Suite[] };
const specs = (suites: Suite[] = []): Spec[] => suites.flatMap((suite) => [...(suite.specs ?? []), ...specs(suite.suites)]);

const areas = new Set<string>(Object.keys(AREAS));
const known = new Set([...areas, ...OTHER_TAGS]);
const used = new Set<string>();
const problems: string[] = [];
for (const spec of specs(report.suites)) {
  const place = `${spec.file}:${spec.line} "${spec.title}"`;
  // Playwright keeps a tag with or without its @, as it was written.
  const tags = spec.tags.map((tag) => `@${tag.replace(/^@/, "")}`);
  tags.forEach((tag) => used.add(tag));
  const unknown = tags.filter((tag) => !known.has(tag));
  if (unknown.length > 0) problems.push(`${place} has a tag that is no area: ${unknown.join(", ")}.`);
  if (!tags.some((tag) => areas.has(tag))) problems.push(`${place} has no area tag.`);
}
for (const area of areas) if (!used.has(area)) problems.push(`No browser test has the area ${area}. Tag one, or take the area out of e2e/areas.mts.`);

if (problems.length > 0) {
  console.error(problems.join("\n"));
  console.error(`\nGive every browser test at least one area, such as { tag: ["@motion"] }. The areas: ${[...areas].join(", ")} (see e2e/areas.mts).`);
  process.exit(1);
}
console.log(`Every browser test has an area (${specs(report.suites).length} tests).`);
