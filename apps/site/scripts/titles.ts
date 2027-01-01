// The titles of the finished Chinese pages in `out/`. They have fonts of their own, with only the signs that titles use (fonts.ts makes them, and
// check-site.ts looks whether one is missing).
import { globSync, readFileSync } from "node:fs";
import path from "node:path";

export const OUT = path.join(import.meta.dirname, "..", "out");
/** Turns the signs that HTML writes in its own way back into themselves. */
export const plain = (text: string) => text.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#x27;", "'");

/** The signs somebody sees: no space, and not the mark where a line may end. */
export const signsOf = (title: string) => [...title.replace(/[\s\u200B]/g, "")];

/** The same as in src/shared/styles/base.css. A title that only a screen reader says needs no font. */
const isTitle = (tag: string, set: string) => (/h[12]/.test(tag) || /\bsection-title\b/.test(set)) && !/class="sr"/.test(set);
export const chineseTitles = () =>
  globSync("**/*.html", { cwd: OUT, exclude: ["media/**"] }).flatMap((page) => {
    const html = readFileSync(path.join(OUT, page), "utf8");
    if (!/<html[^>]* lang="zh/.test(html)) return [];
    return [...html.matchAll(/<(h[1-3]|p)\b([^>]*)>(.*?)<\/\1>/gs)].filter(([, tag, set]) => isTitle(tag, set)).map(([, , , inside]) => ({ page, title: plain(inside.replace(/<[^>]*>/g, "")) }));
  });
