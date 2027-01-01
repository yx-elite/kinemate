// Measures how smoothly the finished site runs in Chromium: each place, how many pictures it drew, the time that 95 of 100 stayed under, the longest one,
// and how many took over 34 ms. Run it on a computer that does nothing else, with the site served by `pnpm --filter site start`. An empty page is measured
// too: what it shows is the computer, not the site.
//   pnpm --filter site smooth [light|dark] [width] [height]
import { chromium } from "@playwright/test";

const SITE = process.env.SITE ?? "http://127.0.0.1:3550",
  /** In pixels a second. */
  CALM = 1400,
  QUICK = 4500;
const [look = "light", width = "1440", height = "900"] = process.argv.slice(2);

/** Runs in the page. */
async function measure({ calm, quick, empty }: { calm: number; quick: number; empty: boolean }) {
  const picture = () => new Promise<number>((done) => requestAnimationFrame(() => done(performance.now()))),
    wait = (ms: number) => new Promise((done) => setTimeout(done, ms)),
    rows: Record<string, string | number>[] = [];
  async function watch(place: string, go: () => Promise<unknown>) {
    const gaps: number[] = [];
    let last = await picture(),
      runs = true;
    const end = go().then(() => (runs = false));
    while (runs) {
      const now = await picture();
      gaps.push(now - last);
      last = now;
    }
    await end;
    gaps.sort((a, b) => a - b);
    rows.push({
      place,
      pictures: gaps.length,
      "95 of 100": Math.round(gaps[Math.floor(gaps.length * 0.95)]),
      longest: Math.round(gaps.at(-1)!),
      "over 34 ms": gaps.filter((gap) => gap > 34).length,
    });
    await wait(300);
  }
  async function to(top: number, speed: number) {
    const from = scrollY,
      long = (Math.abs(top - from) / speed) * 1000,
      start = performance.now();
    for (let done = 0; done < 1;) {
      done = Math.min(1, (performance.now() - start) / long);
      scrollTo({ top: from + (top - from) * done, behavior: "instant" });
      await picture();
    }
  }
  if (empty) document.body.innerHTML = "<div style='height:20000px;background:linear-gradient(#fff,#ccc)'></div>";
  const foot = () => document.documentElement.scrollHeight - innerHeight;
  for (const [name, speed] of [
    ["calm", calm],
    ["quick", quick],
  ] as const) {
    await watch(`${name}, down`, () => to(foot(), speed));
    await watch(`${name}, up`, () => to(0, speed));
  }
  if (empty) return rows;
  for (const section of document.querySelectorAll<HTMLElement>("main > section[id]")) {
    section.scrollIntoView({ behavior: "instant" });
    await wait(1500);
    await watch(`light and dark at #${section.id}`, async () => {
      document.querySelector<HTMLElement>("[data-theme-switch]")!.click();
      await wait(700);
    });
  }
  return rows;
}

const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu-rasterization", "--ignore-gpu-blocklist"] });
for (const [name, path] of [
  ["An empty page", "/robots.txt"],
  ["The home page", "/"],
] as const) {
  const page = await browser.newPage({
    viewport: { width: Number(width), height: Number(height) },
    deviceScaleFactor: 2,
    colorScheme: look === "dark" ? "dark" : "light",
  });
  await page.goto(SITE + path);
  await page.waitForTimeout(3500);
  console.log(name);
  console.table(await page.evaluate(measure, { calm: CALM, quick: QUICK, empty: path !== "/" }));
  await page.close();
}
await browser.close();
