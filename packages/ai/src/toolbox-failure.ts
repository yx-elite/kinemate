import { runProgram } from "@kinemate/programs";
import { errorText } from "./problems.ts";

const LINES = 40;

/**
 * Why the tool box didn't start, as lines for the log. The AI program keeps the tool box's own words
 * to itself, so Kinemate starts it once more, just as the program did, with nothing to read: one that
 * can start then ends at once. Runs only after a failure. `status` is what the AI program said of it.
 */
export async function whyNoToolbox(python: string, folder: string, status: string): Promise<string[]> {
  const args = ["-m", "kinemate_toolbox", folder];
  const lines = [`The AI program said of the tool box: ${status}`, [python, ...args].join(" ")];
  try {
    const { code, stderr, timedOut } = await runProgram(python, args, { env: { ...process.env, PYTHONUTF8: "1" }, timeoutMs: 10_000 });
    if (code === 0) return [...lines, "Kinemate started it once more, and this time it worked."];
    return [...lines, ...stderr.trim().split(/\r?\n/).filter(Boolean).slice(-LINES), timedOut ? "It didn't end in 10 seconds." : `It ended with code ${code}.`];
  } catch (error) {
    return [...lines, errorText(error)];
  }
}
