import { afterEach, expect, it, vi } from "vitest";
import { startWithLines } from "./program-lines.ts";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each([
  ["0.1.1", "0.1.1"],
  ["", "0.0.0"],
])("says the version of the installed app, and of no release when it runs from the code (%j)", async (installed, said) => {
  vi.stubEnv("KINEMATE_APP_VERSION", installed);
  vi.resetModules();
  expect((await import("./program-lines.ts")).KINEMATE_VERSION).toBe(said);
});

/** What Kinemate hears from a program that writes `pieces`, each on its own, a moment after the one before. */
async function heard(...pieces: (string | number[])[]): Promise<string[]> {
  const write = `(async () => { for (const piece of ${JSON.stringify(pieces)}) { process.stdout.write(typeof piece === "string" ? piece : Buffer.from(piece)); await new Promise((next) => setTimeout(next, 30)); } })()`;
  const lines: string[] = [];
  await new Promise<void>((closed) => startWithLines(process.execPath, ["-e", write], { cwd: process.cwd(), env: process.env }, (line) => lines.push(line), closed));
  return lines;
}

it("hears a message with a line separator or a paragraph separator in it as one line", async () => {
  const said = JSON.stringify({ text: "Stopper 1 rises.\u2028Stopper 2 stays.\u2029Both hold." });
  expect(said).toContain("\u2028");
  expect(await heard(`${said}\n{}\n`)).toEqual([said, "{}"]);
});

it("hears lines whole, however the program's output is cut, with Windows line endings and a last line that has none", async () => {
  // The two bytes of "°" come apart, and so do a line and its ending.
  const [first, second] = [...Buffer.from("°")];
  expect(await heard("It turns 90", [first!], [second!], " and stops.\r", "\n\r\n\nIt ", "waits.\nDone.")).toEqual(["It turns 90° and stops.", "It waits.", "Done."]);
});
