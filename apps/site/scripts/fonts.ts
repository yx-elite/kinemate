// Makes the site's own small font files anew: the logo's, and the two of the Chinese titles, each with only the signs it is used for. Build the site first:
// the titles are read from its pages. Needs uv, as the geometry worker does, and the internet, where the whole fonts come from.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { chineseTitles, signsOf } from "./titles.ts";

const ROOT = path.join(import.meta.dirname, "..", "..", ".."),
  FONTS = path.join(import.meta.dirname, "..", "src", "page", "fonts");

const signs = [...new Set(chineseTitles().flatMap(({ title }) => signsOf(title)))].sort();
if (!signs.length) throw new Error("There are no Chinese pages in out/. Build the site first.");
/** The letters, numbers and signs of a keyboard, as `unicode-range` says it in src/page/fonts/titles.css. */
const isLatin = (sign: string) => /[!-~]/.test(sign);

function make(file: string, font: string, weight: number, signs: string) {
  execFileSync("uv", ["run", "packages/design/scripts/cut-font.py", "--", font, String(weight), signs, path.join(FONTS, file)], { cwd: ROOT, stdio: "inherit" });
}
const latin = signs.filter(isLatin).join(""),
  chinese = signs.filter((sign) => !isLatin(sign)).join("");
make("unbounded-kinemate.woff2", "unbounded", 600, "Kinemate");
make("unbounded-titles.woff2", "unbounded", 600, latin);
make("noto-titles.woff2", "noto-sans-sc", 760, chinese);
writeFileSync(path.join(FONTS, "titles.json"), `${JSON.stringify({ latin, chinese }, null, 2)}\n`);
