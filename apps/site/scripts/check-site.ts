// Reads the finished site in `out/` and fails on a link that leads nowhere, a file that is missing, anything loaded from another website, and a Chinese
// title with a sign that its font lacks.
import { existsSync, globSync, readFileSync } from "node:fs";
import path from "node:path";
import { ADDRESS } from "../src/site.ts";
import { chineseTitles, OUT, plain, signsOf } from "./titles.ts";

const site = path.join(import.meta.dirname, ".."),
  /** Where the media come from, when that is another address than the site's. */
  MEDIA = process.env.NEXT_PUBLIC_SITE_MEDIA,
  media = new Set(Object.entries(JSON.parse(readFileSync(path.join(site, "media.json"), "utf8")) as Record<string, object>).flatMap(([group, all]) => Object.keys(all).map((name) => `/media/${group}/${name}`)));
const faults = new Set<string>();

const read = (file: string) => readFileSync(path.join(OUT, file), "utf8");
/** The file that answers an address of this site. */
const fileOf = (address: string) => [address, path.join(address, "index.html")].map((file) => path.relative("/", file)).find((file) => path.extname(file) && existsSync(path.join(OUT, file)));

const pages = globSync("**/*.html", { cwd: OUT, exclude: ["media/**"] }),
  ids = new Map(pages.map((page) => [page, new Set([...read(page).matchAll(/ id="([^"]+)"/g)].map(([, id]) => plain(id)))]));

/** `loads`: the page loads it by itself. Else it is a link, which may lead to another website. */
function check(from: string, address: string, loads: boolean) {
  if (/^(data|blob|mailto):/.test(address) || (MEDIA && address.startsWith(MEDIA))) return;
  const home = new URL(`/${from.split(path.sep).join("/")}`, "http://site"),
    to = new URL(address, home);
  if (to.origin !== home.origin) {
    if (loads) faults.add(`${from} loads ${address} from another website`);
    return;
  }
  const name = decodeURIComponent(to.pathname),
    file = to.pathname === home.pathname ? from : fileOf(name);
  // The list says what belongs there. Whether a big file is on this computer is the other script's question (media.ts).
  if (!file) {
    if (!media.has(name)) faults.add(`${from}: nothing is at ${address}`);
    return;
  }
  if (to.hash && !ids.get(file)?.has(decodeURIComponent(to.hash.slice(1)))) faults.add(`${from}: there is no place ${address}`);
}

for (const page of pages) {
  for (const [tag, name] of read(page).matchAll(/<([a-z]+)\s[^>]*>/g)) {
    for (const [, kind, value] of tag.matchAll(/\s(href|src|srcSet|srcset|poster)="([^"]*)"/g)) {
      const all = kind.toLowerCase() === "srcset" ? value.split(", ").map((one) => one.split(" ")[0]) : [value],
        // What search engines read: the address the page calls its own, and the same page in each language.
        isName = /rel="(canonical|alternate)"/.test(tag);
      for (const one of all) check(page, isName ? plain(one).replace(ADDRESS, "") || "/" : plain(one), name !== "a");
    }
  }
}
for (const sheet of globSync("**/*.css", { cwd: OUT })) for (const [, address] of read(sheet).matchAll(/url\(["']?([^"')]+)["']?\)/g)) if (!/^(#|%23)/.test(address)) check(sheet, address, true);

const { latin, chinese } = JSON.parse(readFileSync(path.join(site, "src/page/fonts/titles.json"), "utf8")) as Record<string, string>;
for (const { page, title } of chineseTitles()) {
  const lacks = signsOf(title).filter((sign) => !(latin + chinese).includes(sign));
  if (lacks.length) faults.add(`${page}: the title font lacks ${lacks.join(" ")} of "${title}". Run pnpm --filter site fonts, then build again`);
}

for (const fault of faults) console.error(fault);
console.log(`${pages.length} pages checked, ${faults.size} faults.`);
if (faults.size) process.exitCode = 1;
