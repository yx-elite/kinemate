// Draws the picture of each machine in the library, light and dark, all after the one rule in README.md.
//
//   pnpm build
//   node packages/library/pictures/draw.mjs <address of a list.json> <folder for the pictures> [machine ids]
//
// It starts a throwaway Kinemate with data of its own, opens each machine from the list, moves the camera until the
// machine is as big as the rule says, and stops with an error when a picture breaks the rule.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

/** The rule. Shares are of the picture's width or height. */
const RULE = {
  /** The machine fills this much of the width or of the height, whichever it reaches first. */
  wide: 0.8,
  high: 0.78,
  /** How far off the size and the middle may be, and the least free room at each edge. */
  off: 0.01,
  room: 0.09,
  /** How high the camera stands over the floor, in degrees, and where the sun stands, seen from above (`sunDirection` in look.json). */
  camera: 22,
  sun: { sunDirection: 305, sunHeight: 62 },
  /** One square of the floor, as a share of the picture's width at the machine. Every fifth line is stronger. */
  square: 1 / 11,
  /** The picture, and how much of the height the 3D view draws it takes, so each one has the same lens. */
  size: [1200, 750],
  lens: 0.54,
  /** Parts that stand in the floor. The ground is see-through, so they would hang under the feet. */
  inFloor: "Wedge Anchor",
};
const GROUND = {
  light: { near: "#F7F8FA", far: "#E3E6EB", line: "11 11 12", thin: 0.07, thick: 0.13 },
  dark: { near: "#363B45", far: "#15171B", line: "245 245 244", thin: 0.055, thick: 0.1 },
};
/** Half the 3D view's own angle, up and down (`FIELD_OF_VIEW` in packages/viewer/src/stage.ts). */
const HALF_VIEW = Math.tan((17.5 * Math.PI) / 180);

const here = import.meta.dirname, web = path.join(here, "../../../apps/web"), port = Number(process.env.PORT ?? 3513), base = `http://127.0.0.1:${port}`;
const machines = JSON.parse(readFileSync(path.join(here, "machines.json"), "utf8"));
const [list, out, ...only] = process.argv.slice(2);
if (!list || !out) throw new Error("Say where the list is and where the pictures go: node draw.mjs <list.json address> <folder> [ids]");
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(path.join(web, "package.json"))("@playwright/test");

const radians = (degrees) => (degrees * Math.PI) / 180;
const plus = (a, b, times = 1) => a.map((one, at) => one + b[at] * times);
const dot = (a, b) => a.reduce((sum, one, at) => sum + one * b[at], 0);
/** How far each side of a drawing is turned from -Y, its usual front. */
const FRONTS = { "-y": 0, "+x": 90, "+y": 180, "-x": 270 };

/** Where the camera looks from, in the drawing's own axes: back to the camera, right and up. `turn` is counted from the machine's front. */
function directions(front, turn, high) {
  const around = radians(FRONTS[front] - 90 + turn), up = radians(high);
  const [x, y] = [Math.cos(around), Math.sin(around)];
  return { back: [x * Math.cos(up), y * Math.cos(up), Math.sin(up)], right: [-y, x, 0], up: [-x * Math.sin(up), -y * Math.sin(up), Math.cos(up)] };
}

const data = mkdtempSync(path.join(tmpdir(), "kinemate-pictures-")), work = path.join(data, "work");
mkdirSync(path.join(data, "home"), { recursive: true });
mkdirSync(work);
const settings = { format: 1, provider: null, defaultFolder: work, theme: "system", language: "en", recentWorkspaces: [], welcomed: true, floorGrid: process.env.CHECK_GRID === "1", motionArrows: false, panels: { left: [], right: [], float: ["parts", "details", "chat"] } };
writeFileSync(path.join(data, "home/settings.json"), JSON.stringify(settings));
const nothing = path.join(data, "no-such-program");
const app = spawn(process.execPath, [createRequire(path.join(web, "package.json")).resolve("next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  cwd: web,
  stdio: "ignore",
  env: { ...process.env, KINEMATE_HOME: path.join(data, "home"), KINEMATE_USER: "kinemate", KINEMATE_COMPUTER: "Kinemate", KINEMATE_LIBRARY: list, KINEMATE_KEYCHAIN_SERVICE: "Kinemate library pictures", ...Object.fromEntries(["CLAUDE", "CODEX", "ANTIGRAVITY", "GEMINI_CLI", "OPENCODE"].map((one) => [`KINEMATE_${one}_PATH`, nothing])) },
});
const ask = async (at, body) => {
  const answer = await fetch(`${base}/api/${at}`, body && { method: "POST", headers: { origin: base, "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!answer.ok) throw new Error(`${at}: ${await answer.text()}`);
  return answer.json();
};
const until = async (what, done, tries = 300) => {
  for (let at = 0; at < tries; at++) {
    const found = await done().catch((error) => (at === tries - 1 ? Promise.reject(error) : undefined));
    if (found) return found;
    await new Promise((next) => setTimeout(next, 200));
  }
  throw new Error(`Waited too long for ${what}`);
};

let browser;
try {
  await until("Kinemate", () => ask("samples"));
  browser = await chromium.launch({ channel: "chromium", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
  const paper = await browser.newPage();
  let broken = false;
  const waiting = only.length ? only : Object.keys(machines);
  // Three at a time: more would only wait for the graphics card.
  await Promise.all(
    [1, 2, 3].map(async () => {
      for (let id = waiting.shift(); id; id = waiting.shift())
        for (const line of await draw(id, paper)) {
          console.log(line.text);
          broken ||= line.broken;
        }
    }),
  );
  if (broken) process.exitCode = 1;
} finally {
  await browser?.close();
  app.kill();
  rmSync(data, { recursive: true, force: true });
}

/** Opens one machine and draws it in both themes. */
async function draw(id, paper) {
  const { turn, high = RULE.camera, hide = [], second, size = 1, aside = [0, 0] } = machines[id];
  await ask(`samples/${id}`, {});
  await until(id, async () => (await ask("samples")).samples.find((one) => one.id === id)?.here);
  const { workspaceId, moduleId } = await ask(`samples/${id}/open`, {});
  const folder = readdirSync(work).map((one) => path.join(work, one, "modules", moduleId)).find((one) => existsSync(one));
  const read = (name) => JSON.parse(readFileSync(path.join(folder, name), "utf8"));
  const look = read("look.json"), { front = "-y", floor = 0 } = read("placement.json"), { revision } = read("current.json");
  // `cache/<revision>/r<recipe>/parts.json`: a sample comes with one recipe.
  const cache = path.join("cache", revision), { parts } = read(path.join(cache, readdirSync(path.join(folder, cache))[0], "parts.json"));
  const hidden = [...hide, ...parts.map((part) => part.path).filter((one) => one.split("/").at(-1).startsWith(RULE.inFloor))];
  const { back, right, up } = directions(front, turn, high);
  let target = [0, 0, 1], distance = 16;
  const lines = [];
  // The camera is found once, so nothing moves in a picture when the theme changes.
  for (const theme of ["dark", "light"]) {
    const context = await browser.newContext({ viewport: { width: 1900, height: 1300 }, deviceScaleFactor: 2, reducedMotion: "reduce", colorScheme: theme, locale: "en-GB" });
    await context.addInitScript(([key, value]) => localStorage.setItem(key, value), [`km-hidden:${workspaceId}/${moduleId}/${revision}`, JSON.stringify({ hidden, shown: [], fasteners: "shown", smaller: 0 })]);
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    for (let round = 0; ; round++) {
      const position = plus(target, back, distance);
      writeFileSync(path.join(folder, "look.json"), JSON.stringify({ ...look, light: RULE.sun, background: { backdrop: "colour", colour: theme === "dark" ? "#1a1c20" : "#fbfbfc" }, style: { visual: "realistic" }, views: [{ id: "picture", name: "Picture", position, target }] }));
      await page.goto(`${base}/workspaces/${workspaceId}/modules/${moduleId}/model${second === undefined ? "" : "?view=motion"}`);
      await page.waitForSelector('[role="img"][data-state="ready"][data-detail="full"]');
      const covered = second === undefined ? 0 : await wind(page, second);
      await page.keyboard.press("Shift+Digit1");
      await page.addStyleTag({ content: "html,body{background:transparent!important} body *{visibility:hidden!important} [role=img][data-state]>canvas,[role=img][data-state] canvas:first-of-type{visibility:visible!important}" });
      const box = await page.evaluate(() => {
        const [big, ...rest] = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height);
        for (const one of rest) one.style.setProperty("visibility", "hidden", "important");
        const { left, top, width, height } = big.getBoundingClientRect();
        return { left, top, width, height };
      });
      // The view is still while it adds up its pictures, for the soft shadows.
      await page.waitForTimeout(round ? 1800 : 2600);
      const whole = box.height + covered, [high, wide] = [whole * RULE.lens, whole * RULE.lens * 1.6];
      const clip = { x: box.left + (box.width - wide) / 2, y: box.top + (box.height - covered - high) / 2, width: wide, height: high };
      if (clip.x < box.left || clip.y < box.top) throw new Error(`${id}: the picture reaches past the 3D view`);
      const drawn = (await page.screenshot({ omitBackground: true, clip })).toString("base64");
      const lens = { across: 1 / (RULE.lens * 1.6 * HALF_VIEW), up: 1 / (RULE.lens * HALF_VIEW) };
      const seen = await paper.evaluate(measure, drawn);
      const fills = Math.max(seen.width / (RULE.wide * size), seen.height / (RULE.high * size));
      const middle = [seen.left + seen.width / 2 - 0.5 - aside[0], seen.top + seen.height / 2 - 0.5 - aside[1]];
      const fits = Math.abs(fills - 1) < 0.004 && Math.hypot(...middle) < 0.004;
      if (!fits && theme === "dark" && round < 7) {
        // Across first, at the size the machine has now, then nearer or farther.
        target = plus(plus(target, right, (middle[0] * 2 * distance) / lens.across), up, (-middle[1] * 2 * distance) / lens.up);
        distance *= fills;
        continue;
      }
      const room = { left: seen.left, right: 1 - seen.left - seen.width, top: seen.top, bottom: 1 - seen.top - seen.height };
      const broken = Math.abs(fills - 1) > RULE.off || Math.hypot(...middle) > RULE.off || Math.min(...Object.values(room)) < RULE.room;
      const percent = (share) => `${(share * 100).toFixed(1)}%`;
      lines.push({ broken, text: `${broken ? "BROKEN " : "ok     "}${id} ${theme}: ${percent(seen.width)} wide, ${percent(seen.height)} high, free ${Object.entries(room).map(([side, share]) => `${side} ${percent(share)}`).join(", ")} (${round + 1} rounds, ${distance.toFixed(2)} m away)` });
      const floorLines = grid({ target, distance, back, right, up, lens, floor: floor / 1000 });
      const made = await paper.evaluate(finish, { drawn, size: RULE.size, ground: GROUND[theme], floorLines });
      writeFileSync(path.join(out, `${id}-${theme}.webp`), Buffer.from(made, "base64"));
      break;
    }
    await context.close();
  }
  return lines;
}

/** Winds the cycle to `second`. Gives back how much of the view's foot the timeline covers. */
async function wind(page, second) {
  const dock = page.getByRole("region", { name: "Timeline" }), ruler = await dock.getByRole("group", { name: "Ruler" }).boundingBox();
  const cycle = Number((await dock.innerText()).match(/\/\s*([\d.]+) s/)[1]);
  await page.mouse.click(ruler.x + 8 + (second / cycle) * (ruler.width - 16), ruler.y + ruler.height / 2);
  await page.keyboard.press("Escape");
  const { y } = await dock.boundingBox(), stage = await page.locator('[role="img"][data-state]').first().boundingBox();
  return stage.y + stage.height - y;
}

/** The lines of the floor as the camera sees them, as shares of the picture, each piece with its strength. They follow the drawing's axes, and a square is as big in every picture. */
function grid({ target, distance, back, right, up, lens, floor }) {
  const square = ((2 * distance) / lens.across) * RULE.square, eye = plus(target, back, distance), pieces = [], reach = 40;
  // Where the view's middle meets the floor: a line crosses there in every picture.
  const middle = plus(eye, back, -(eye[2] - floor) / back[2]);
  const see = (point) => {
    const from = plus(point, eye, -1), deep = -dot(from, back);
    return deep < distance * 0.05 ? null : [0.5 + (dot(from, right) / deep) * lens.across * 0.5, 0.5 - (dot(from, up) / deep) * lens.up * 0.5, deep];
  };
  for (const along of [0, 1]) for (let at = -reach; at <= reach; at++) for (let step = -reach; step < reach; step++) {
    const end = (by) => see([0, 1].map((axis) => middle[axis] + square * (axis === along ? by : at)).concat(floor));
    const [from, to] = [end(step), end(step + 1)];
    if (!from || !to) continue;
    const far = Math.max(0, 1 - Math.hypot(at, step + 0.5) / (reach * 0.5));
    if (far > 0) pieces.push([from[0], from[1], to[0], to[1], far, at % 5 === 0]);
  }
  return pieces;
}

// The two below run in a page.

/** What the machine covers of the picture, as shares. Its shadow is see-through and doesn't count; nor does a lone pixel. */
async function measure(drawn) {
  const picture = new Image();
  picture.src = `data:image/png;base64,${drawn}`;
  await picture.decode();
  const { width, height } = picture, pen = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
  pen.drawImage(picture, 0, 0);
  const { data } = pen.getImageData(0, 0, width, height), columns = new Uint32Array(width), rows = new Uint32Array(height);
  for (let at = 0; at < width * height; at++) if (data[at * 4 + 3] > 215) columns[at % width]++, rows[(at / width) | 0]++;
  const ends = (counts) => [counts.findIndex((one) => one > 3), counts.length - counts.toReversed().findIndex((one) => one > 3)];
  const [left, right] = ends(columns), [top, bottom] = ends(rows);
  return { left: left / width, top: top / height, width: (right - left) / width, height: (bottom - top) / height };
}

/** Ground, floor lines, then the machine with its shadow. Made smaller in steps, so a thin fence stays calm. */
async function finish({ drawn, size: [width, height], ground, floorLines }) {
  const picture = new Image();
  picture.src = `data:image/png;base64,${drawn}`;
  await picture.decode();
  const big = new OffscreenCanvas(width * 2, height * 2), pen = big.getContext("2d");
  pen.scale(2, 2);
  pen.imageSmoothingQuality = "high";
  pen.save();
  pen.translate(width / 2, height * 0.42);
  pen.scale(width * 0.6, height * 0.7);
  const light = pen.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, ground.near);
  light.addColorStop(1, ground.far);
  pen.fillStyle = light;
  pen.fillRect(-2, -2, 4, 4);
  pen.restore();
  for (const [x, y, toX, toY, far, strong] of floorLines) {
    pen.strokeStyle = `rgb(${ground.line} / ${(strong ? ground.thick : ground.thin) * far})`;
    pen.lineWidth = 1.5;
    pen.beginPath();
    pen.moveTo(x * width, y * height);
    pen.lineTo(toX * width, toY * height);
    pen.stroke();
  }
  pen.drawImage(picture, 0, 0, width, height);
  const small = new OffscreenCanvas(width, height), last = small.getContext("2d");
  last.imageSmoothingQuality = "high";
  last.drawImage(big, 0, 0, width, height);
  const bytes = new Uint8Array(await (await small.convertToBlob({ type: "image/webp", quality: 0.84 })).arrayBuffer());
  let text = "";
  for (const one of bytes) text += String.fromCharCode(one);
  return btoa(text);
}
