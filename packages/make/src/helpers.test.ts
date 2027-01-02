import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { runJob } from "./helpers.ts";

// A stand-in for the Python side: it does what the job's folder says, and dies when told to.
const room = await mkdtemp(path.join(tmpdir(), "kinemate-helpers-"));
afterAll(() => rm(room, { recursive: true, force: true, maxRetries: 5 }));
const program = path.join(room, "stand-in.mjs");
await writeFile(
  program,
  `import { appendFileSync, readFileSync } from "node:fs"; import { createInterface } from "node:readline";
for await (const folder of createInterface({ input: process.stdin })) {
  const job = readFileSync(folder + "/job", "utf8");
  if (job === "die") { console.error("It broke."); process.exit(3); }
  if (job === "hang") await new Promise((resolve) => setTimeout(resolve, 60000));
  appendFileSync(folder + "/who", String(process.pid) + " ");
  process.stdout.write("a word of its own" + "\\nKINEMATE DONE " + folder + "\\n");
}`,
);
const job = async (what: string) => {
  const folder = await mkdtemp(path.join(room, "job-"));
  await writeFile(path.join(folder, "job"), what);
  return folder;
};
const who = (folder: string) => readFile(path.join(folder, "who"), "utf8");

it("gives one program one job after the other, and two at once to two", async () => {
  const [a, b, c, d] = [await job("a"), await job("b"), await job("c"), await job("d")];
  await runJob(program, a, 10_000);
  await runJob(program, b, 10_000);
  expect(await who(a)).toBe(await who(b));
  await Promise.all([runJob(program, c, 10_000), runJob(program, d, 10_000)]);
  expect(await who(c)).not.toBe(await who(d));
});

it("says why a program ended or that it took too long, and the next job still runs", async () => {
  expect(await runJob(program, await job("die"), 10_000)).toEqual({ timedOut: false, why: "It broke." });
  expect(await runJob(program, await job("hang"), 300)).toMatchObject({ timedOut: true });
  const next = await job("next");
  expect(await runJob(program, next, 10_000)).toEqual({ timedOut: false, why: "" });
  expect(await who(next)).not.toBe("");
});
