import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Tests that start real programs, such as Claude Code stand-ins, the tool box or the worker. On a slow
 * computer they take the processor from tests that watch the clock, such as the lock's heartbeat, so
 * they run apart: after the others, one file at a time.
 */
const PROGRAMS = [
  "apps/desktop/main.test.ts",
  "apps/web/src/server/ai-asks.test.ts",
  "apps/web/src/server/ai-runs.test.ts",
  "apps/web/src/server/ai-runs-waiting.test.ts",
  "apps/web/src/server/ai-routes.test.ts",
  "apps/web/src/server/two-copies.test.ts",
  "apps/web/src/server/two-machines.test.ts",
  "apps/web/src/server/usage-per-provider.test.ts",
  "packages/ai/src/acp/contract.test.ts",
  "packages/ai/src/acp/replay.test.ts",
  "packages/ai/src/claude/run.test.ts",
  "packages/ai/src/claude/contract.test.ts",
  "packages/ai/src/claude/real-run.test.ts",
  "packages/ai/src/claude/sign-in.test.ts",
  "packages/ai/src/claude/test-question.test.ts",
  "packages/ai/src/codex/replay.test.ts",
  "packages/ai/src/program-lines.test.ts",
  "packages/ai/src/testing/fake-program.test.ts",
  "packages/geometry/src/match-revisions.test.ts",
  "packages/geometry/src/revision-job.test.ts",
  "packages/geometry/src/run-job.test.ts",
  "packages/programs/src/programs.test.ts",
  "packages/workspace/src/own-folders.test.ts",
];

/**
 * The disk of a Windows computer at GitHub now and then stands still for some seconds: a test that takes 2 s then
 * took over 5 s, another one each time. So there a test, and a wait inside it, has four times as long as usual.
 */
const SLOW_DISK = process.platform === "win32" ? { testTimeout: 20_000, hookTimeout: 40_000, expect: { poll: { timeout: 4_000 } } } : {};

export default defineConfig({
  // The web app's `@/` alias, so tests can load its helper routes.
  resolve: { alias: [{ find: /^@\//, replacement: fileURLToPath(new URL("./apps/web/src/", import.meta.url)) }] },
  test: {
    passWithNoTests: true,
    ...SLOW_DISK,
    projects: [
      { extends: true, test: { name: "unit", include: ["{apps,packages}/*/src/**/*.test.{ts,tsx}", "apps/web/scripts/*.test.mts", "apps/desktop/*.test.ts"], exclude: PROGRAMS } },
      { extends: true, test: { name: "programs", include: PROGRAMS, fileParallelism: false, sequence: { groupOrder: 1 } } },
    ],
  },
});
