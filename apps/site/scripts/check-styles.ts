// Fails on a name in the site's styles that nothing on the site wears: a class, an id, a data attribute, or a variable nobody reads.
import { globSync, readFileSync } from "node:fs";
import path from "node:path";

const SRC = path.join(import.meta.dirname, "..", "src");
const read = (pattern: string) => globSync(pattern, { cwd: SRC }).map((file) => ({ file, text: readFileSync(path.join(SRC, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "") }));
const sheets = read("**/*.css"),
  code = read("**/*.{ts,tsx}")
    .map(({ text }) => text.replace(/^\s*\/\/.*$/gm, ""))
    .join("\n"),
  styles = sheets.map(({ text }) => text).join("\n");

const words = new Set(code.match(/[\w-]+/g)),
  /** Names that the code puts together, such as `on-${look}`: what stands before the blank. */
  starts = [...code.matchAll(/([\w-]+-)\$\{/g)].map(([, start]) => start);
const worn = (name: string) => words.has(name) || starts.some((start) => name.startsWith(start));
/** `data-of-now` is `dataset.ofNow` in the code. */
const inCode = (name: string) => name.slice("data-".length).replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());

let faults = 0;
for (const { file, text } of sheets) {
  const fault = (name: string) => {
    console.error(`src/${file}: nothing uses ${name}`);
    faults++;
  };
  // Without the values, so `0.5s` is no class, and without the addresses.
  const selectors = text.replace(/url\([^)]*\)/g, "").replace(/:\s[^;{}]*;/g, ";").replace(/@[^{;]*[{;]/g, "");
  for (const name of new Set(selectors.match(/[.#][a-z][\w-]*/g))) if (!worn(name.slice(1))) fault(name);
  for (const name of new Set(selectors.match(/data-[\w-]+/g))) if (!worn(name) && !words.has(inCode(name))) fault(name);
  // A variable of the app's buttons is read in the app.
  for (const [, name] of text.matchAll(/^\s*(--[\w-]+):/gm)) if (!name.startsWith("--btn-") && !/^--(km|radius)-/.test(name) && !styles.includes(`var(${name}`) && !code.includes(name)) fault(name);
}
console.log(`${sheets.length} style files checked, ${faults} faults.`);
if (faults) process.exitCode = 1;
