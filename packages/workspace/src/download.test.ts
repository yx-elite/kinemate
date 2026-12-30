import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterAll, expect, it, vi } from "vitest";

/** Windows says this when you rename a file onto one that is in use. */
vi.mock("node:fs/promises", async (original) => ({
  ...(await original<typeof import("node:fs/promises")>()),
  rename: async () => Promise.reject(Object.assign(new Error("EPERM"), { code: "EPERM" })),
}));

const { downloadFile } = await import("./download.ts");
const { tempFolder, useTempHome } = await import("./test-helpers.ts");

useTempHome();
const FILE = Buffer.from("a model");
const server = createServer((_, response) => response.end(FILE));
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
afterAll(() => new Promise<void>((done) => server.close(() => done())));
const file = { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, size: FILE.length, sha256: createHash("sha256").update(FILE).digest("hex") };

it.each([
  ["ends well when another Kinemate downloaded the same file first and uses it", FILE, true],
  ["fails when the file in use is another one, and leaves it as it was", Buffer.from("another"), false],
])("%s", async (_, there, well) => {
  const folder = await tempFolder("download");
  const target = path.join(folder, "model.gguf");
  await writeFile(target, there);
  const ended = await downloadFile(file, target).then(() => true, () => false);
  expect(ended).toBe(well);
  expect(await readdir(folder)).toEqual(["model.gguf"]);
  expect(await readFile(target)).toEqual(there);
});
