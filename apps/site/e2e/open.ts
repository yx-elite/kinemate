import { existsSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { type Language, LANGUAGES, pathIn, type Text } from "../src/shared/language/language.ts";

/** For a test that plays a film or looks at a large picture. They are not in Git, so it runs only on a computer that has them (docs/site.md). */
export const needsMedia = () => test.skip(!existsSync("public/media"), "The films and large pictures are not here.");

/** For a test that needs a 3D view of `page`. Firefox on GitHub has none. */
export async function needs3d(page: Page) {
  test.skip(!(await page.evaluate(() => document.createElement("canvas").getContext("webgl2"))), "This browser has no 3D.");
}

/** Opens a page and waits until its moving parts are there and the opening is over. */
export async function open(page: Page, path = "/") {
  await page.goto(path);
  await page.locator("html[data-started]").waitFor();
  await page.locator("html:not([data-opening])").waitFor();
}

/** Loads the page again, once it has kept where it stands. */
export async function again(page: Page) {
  await expect.poll(() => page.evaluate(() => history.state?.y === Math.round(scrollY))).toBe(true);
  await page.reload();
  await page.locator("html[data-started]").waitFor();
}

/** Every page, and its name in each language. */
const PAGES: Record<string, Text> = {
  "/": { en: "Kinemate: your STEP file, moving", zh: "Kinemate：STEP 文件，动起来" },
  "/library/": { en: "Library: three machines as STEP files, free to use | Kinemate", zh: "资源库：三台设备的 STEP 文件，免费使用 | Kinemate" },
  "/library/motions/": { en: "Motions | Kinemate", zh: "运动 | Kinemate" },
  "/library/drawings/": { en: "Drawings | Kinemate", zh: "图纸 | Kinemate" },
  "/library/materials/": { en: "Materials | Kinemate", zh: "材质 | Kinemate" },
  "/docs/": { en: "Guides | Kinemate", zh: "指南 | Kinemate" },
};
export function inEveryLanguage(go: (path: string, language: Language, title: string) => void) {
  for (const [path, titles] of Object.entries(PAGES)) for (const language of LANGUAGES) go(pathIn(language, path), language, titles[language]);
}
