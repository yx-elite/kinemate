// The big files of the site: films, large pictures and 3D. They are not in Git. `media.json` lists them, in groups by section, and they lie in
// `public/media/`.
//   pnpm --filter site media check          is every file there, and is it the right one?
//   pnpm --filter site media check --loose  the same, but a missing file is only a warning. So the site builds without them.
//   pnpm --filter site media copy           copies what is missing from the folder in KINEMATE_SITE_MEDIA
//   pnpm --filter site media list           writes the list anew from what lies in `public/media/`
import { createHash } from "node:crypto";
import { copyFileSync, createReadStream, existsSync, globSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";

/** `from` is where a file lies in the folder of the tools that draw them, if it has another name there. */
type Entry = { size: number; sha256: string; from?: string };
type List = Record<string, Record<string, Entry>>;

const site = path.join(import.meta.dirname, ".."),
  LIST = path.join(site, "media.json"),
  FOLDER = path.join(site, "public", "media");

const readList = () => JSON.parse(readFileSync(LIST, "utf8")) as List;
/** Every file of the list, as `hero/cell.glb`. */
const files = (list: List) => Object.entries(list).flatMap(([group, all]) => Object.entries(all).map(([name, entry]) => ({ name: `${group}/${name}`, ...entry })));
const hashOf = async (file: string) => {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
};
const isRight = async (file: string, { size, sha256 }: Entry) => statSync(file).size === size && (await hashOf(file)) === sha256;
/** The names of files, or only how many where a whole group of the list is among them. */
const inShort = (names: string[], list: List) =>
  Object.entries(list).flatMap(([group, all]) => {
    const mine = names.filter((name) => name.startsWith(`${group}/`)),
      count = Object.keys(all).length;
    return mine.length === count ? [`${group}/, all ${count} files`] : mine;
  });
const megabytes = (size: number) => `${(size / 1e6).toFixed(1)} MB`;

async function check(loose: boolean) {
  const listed = readList(),
    all = files(listed),
    missing = all.filter(({ name }) => !existsSync(path.join(FOLDER, name))),
    there = all.filter((file) => !missing.includes(file)),
    wrong: typeof all = [];
  for (const file of there) if (!(await isRight(path.join(FOLDER, file.name), file))) wrong.push(file);
  const known = new Set(all.map(({ name }) => name)),
    unknown = globSync("*/*", { cwd: FOLDER }).filter((name) => !known.has(name.replaceAll(path.sep, "/")) && !path.basename(name).startsWith("."));
  for (const name of inShort(
    missing.map(({ name }) => name),
    listed,
  ))
    console.warn(`Missing: public/media/${name}`);
  for (const { name } of wrong) console.error(`Not the file of the list: public/media/${name}`);
  for (const name of unknown) console.error(`Not in media.json: public/media/${name}`);
  console.log(`${there.length - wrong.length} of ${all.length} media files are there (${megabytes(all.reduce((sum, { size }) => sum + size, 0))} in all).`);
  if (missing.length) console.warn("The site works without them, but where one belongs there is an empty place. docs/site.md says how to get them.");
  return !wrong.length && !unknown.length && (loose || !missing.length);
}

async function copy() {
  const source = process.env.KINEMATE_SITE_MEDIA;
  if (!source) throw new Error("Set KINEMATE_SITE_MEDIA to the folder that has the media.");
  let copied = 0,
    fine = true;
  for (const file of files(readList())) {
    const to = path.join(FOLDER, file.name);
    if (existsSync(to) && (await isRight(to, file))) continue;
    const from = [file.name, file.from].map((name) => name && path.join(source, name)).find((one) => one && existsSync(one));
    if (!from || !(await isRight(from, file))) {
      console.error(from ? `Not the file of the list: ${from}` : `Not in ${source}: ${file.name}`);
      fine = false;
      continue;
    }
    mkdirSync(path.dirname(to), { recursive: true });
    copyFileSync(from, to);
    copied++;
  }
  console.log(`Copied ${copied} files.`);
  return fine;
}

async function list() {
  const before = readList(),
    lines: Record<string, string[]> = {};
  for (const found of globSync("*/*", { cwd: FOLDER }).sort()) {
    const [group, name] = found.split(path.sep),
      file = path.join(FOLDER, found);
    if (name.startsWith(".")) continue;
    const entry: Entry = { size: statSync(file).size, sha256: await hashOf(file), from: before[group]?.[name]?.from };
    (lines[group] ??= []).push(`    ${JSON.stringify(name)}: ${JSON.stringify(entry)}`);
  }
  const groups = Object.entries(lines).map(([group, all]) => `  ${JSON.stringify(group)}: {\n${all.join(",\n")}\n  }`);
  writeFileSync(LIST, `{\n${groups.join(",\n")}\n}\n`);
  return true;
}

const [what, how] = process.argv.slice(2);
const ways: Record<string, () => Promise<boolean>> = { check: () => check(how === "--loose"), copy, list };
if (!ways[what]) throw new Error("Say what to do: check, copy or list.");
if (!(await ways[what]())) process.exitCode = 1;
