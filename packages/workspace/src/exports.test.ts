import { mkdir, readFile, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, expect, test } from "vitest";
import { ExportNotFoundError } from "./errors.ts";
import { exportPath, saveExport } from "./exports.ts";
import { tempFolder, tree } from "./test-helpers.ts";

let root: string;
beforeEach(async () => {
  root = await tempFolder("exports");
});

const page = { name: "Conveyor v003", ending: ".html" };
async function* pieces(...all: string[]) {
  yield* all;
}

test("writes every piece into a new file in the exports folder, and says where it is and how big", async () => {
  const saved = await saveExport(root, page, pieces("Förder", "band"));
  expect(saved).toEqual({ file: "Conveyor v003.html", folder: path.join(root, "exports"), bytes: 11 });
  expect(await readFile(await exportPath(root, saved.file), "utf8")).toBe("Förderband");
  expect(await tree(root)).toEqual(["exports/", "exports/Conveyor v003.html"]);
});

test("writes bytes as they are, such as a video's", async () => {
  async function* bytes() {
    yield new Uint8Array([0, 255, 128]);
    yield new Uint8Array([1]);
  }
  const saved = await saveExport(root, { name: "Conveyor", ending: ".mp4" }, bytes());
  expect(saved.bytes).toBe(4);
  expect([...(await readFile(await exportPath(root, "Conveyor.mp4")))]).toEqual([0, 255, 128, 1]);
});

test("never writes over another export, also when two people save the same name at once", async () => {
  const saved = await Promise.all(["one", "two", "three"].map((text) => saveExport(root, page, pieces(text))));
  expect(saved.map(({ file }) => file).sort()).toEqual(["Conveyor v003 2.html", "Conveyor v003 3.html", "Conveyor v003.html"]);
  const texts = await Promise.all(saved.map(({ folder, file }) => readFile(path.join(folder, file), "utf8")));
  expect(texts).toEqual(["one", "two", "three"]);
});

test("leaves nothing behind when the writing fails or stops halfway", async () => {
  async function* broken() {
    yield "half";
    throw new Error("stopped");
  }
  await expect(saveExport(root, page, broken())).rejects.toThrow("stopped");
  expect(await tree(root)).toEqual(["exports/"]);
});

test("a save you stop leaves nothing, also when every piece was written", async () => {
  const stop = new AbortController();
  async function* stopped() {
    yield "all of it";
    stop.abort();
  }
  await expect(saveExport(root, page, stopped(), stop.signal)).rejects.toThrow();
  expect(await tree(root)).toEqual(["exports/"]);
});

test("the next save clears what a computer that stopped halfway left, but never a save on its way", async () => {
  const folder = path.join(root, "exports");
  const [old, fresh] = ["0", "1"].map((digit) => `.${digit.repeat(8)}-0000-4000-8000-000000000000.tmp`);
  await mkdir(folder);
  for (const file of [old, fresh, ".mine.tmp"]) await writeFile(path.join(folder, file), "half");
  const yesterday = Date.now() / 1000 - 24 * 3600;
  for (const file of [old, ".mine.tmp"]) await utimes(path.join(folder, file), yesterday, yesterday);
  await saveExport(root, page, pieces("whole"));
  expect(await tree(root)).toEqual(["exports/", `exports/${fresh}`, "exports/.mine.tmp", "exports/Conveyor v003.html"]);
});

test("says so when the exports folder can't be made, and asks for no piece", async () => {
  await writeFile(path.join(root, "exports"), "a file in its place");
  let asked = false;
  async function* never() {
    asked = true;
    yield "";
  }
  await expect(saveExport(root, page, never())).rejects.toThrow();
  expect(asked).toBe(false);
});

test("finds only exports, never a file somewhere else", async () => {
  await mkdir(path.join(root, "exports"));
  for (const file of ["gone.html", "../workspace.json", "", ".", ".."]) await expect(exportPath(root, file)).rejects.toThrow(ExportNotFoundError);
});
