// Runs the browser tests the way a slow test computer does, to see on your own computer a test that runs out of time on CI.
// Usage: pnpm e2e:slow, or pnpm e2e:slow e2e/model.spec.ts for one file. See docs/manual-testing.md.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const find = createRequire(path.join(web, "package.json")).resolve;

/**
 * How many busy loops run next to the tests, for each processor core. They take the cores away, so
 * the tests get what a small shared test computer gives them. Measured on one Mac: see
 * docs/manual-testing.md before trusting it on another computer.
 */
const BUSY_PER_CORE = 2;

function run(command, args, env = {}) {
  const { status, error } = spawnSync(command, args, { cwd: web, stdio: "inherit", env: { ...process.env, ...env } });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
}

// The build runs at full speed: only the tests are held back.
run(process.execPath, [find("next/dist/bin/next"), "build"]);
// The loops are threads of this program, so they end with it.
for (let i = 0; i < Math.round(availableParallelism() * BUSY_PER_CORE); i++) new Worker("for (;;);", { eval: true });
run(process.execPath, [find("@playwright/test/cli"), "test", "--grep-invert", "@local", ...process.argv.slice(2)], { KINEMATE_E2E_BUILT: "1", KINEMATE_E2E_SLOW: "1" });
process.exit(0);
