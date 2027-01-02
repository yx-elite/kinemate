import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

/** Another port lets two copies of the repository run their browser tests at the same time. */
export const firstPort = Number(process.env.KINEMATE_E2E_PORT ?? 3100);
const port = firstPort;
const secondPort = port + 10;
/** For a third helper that a test starts itself (pieces.spec.ts). */
export const thirdPort = port + 20;
/** For a fourth one, with the Design page turned on (design.spec.ts). */
export const fourthPort = port + 30;
/** Where the first helper asks for the list of samples. Nothing answers there, but while library.spec.ts serves one. */
export const libraryPort = port + 25;
// Settings for test runs live here, never in your real settings folder.
export const testHome = path.resolve(".cache", "e2e-home");
// A second helper with its own settings and its own person acts as another computer.
export const secondHome = path.resolve(".cache", "e2e-home-second");
export const secondHelper = `http://127.0.0.1:${secondPort}`;
// It also believes it runs in an installed desktop app of this version.
export const secondVersion = "9.8.7";
// Workspaces made by the tests go here. CI points it at a network share for the tests tagged @share.
export const testWorkspaces = process.env.KINEMATE_E2E_WORKSPACES ?? path.resolve(".cache", "e2e-workspaces");
// Deleted workspaces go into a stand-in trash folder, never into this computer's real Trash.
export const testTrashDir = path.resolve(".cache", "e2e-trash");
export const fakeTrashFail = path.resolve(".cache", "e2e-trash-fail");
const standInTrash = path.resolve("..", "..", "packages", "workspace", "test", "stand-in-trash.mjs");
// The helper runs the fake Claude Code. Tests write its answer, such as "signed-out", to this file.
export const fakeClaudeCase = path.resolve(".cache", "e2e-fake-claude-case");
// Tests write this file when the person "finished signing in in the browser".
export const fakeSignedIn = path.resolve(".cache", "e2e-fake-claude-signed-in");
// The fake Claude Code opens sign-in pages with a fake browser, which writes them here.
export const fakeBrowserRecord = path.resolve(".cache", "e2e-fake-browser.txt");
// The script the fake Claude Code plays in an AI run: tests write it before they start a run.
export const fakeClaudeScript = path.resolve(".cache", "e2e-fake-claude-script.json");
// The fake Claude Code writes here what it got in a run, such as each Allow or Deny.
export const fakeRunRecord = path.resolve(".cache", "e2e-fake-claude-run.jsonl");
const fakeClaude = path.resolve("..", "..", "packages", "ai", "test", "fake-claude.mjs");
// `KINEMATE_E2E_REAL_CLAUDE=1 pnpm e2e:local` gives the helper your own Claude Code instead, for the
// one test that pays for a real run (in motion.spec.ts). Every other run uses the stand-in.
export const realClaude = !!process.env.KINEMATE_E2E_REAL_CLAUDE;
const fakeBrowser = path.resolve("..", "..", "packages", "ai", "test", "fake-browser.mjs");
// The other AIs count as not installed, whatever this computer has: each of these points at no file.
const noProgram = path.resolve(".cache", "e2e-no-such-program");
const otherAis = Object.fromEntries(["CODEX", "ANTIGRAVITY", "GEMINI_CLI", "OPENCODE"].map((name) => [`KINEMATE_${name}_PATH`, noProgram]));
// The second helper runs the stand-in worker, which can hang on purpose. It writes the ids of its
// programs here, so a test can check that Cancel ended them all.
export const standInPids = path.resolve(".cache", "e2e-stand-in-pids.json");
const standInWorker = path.resolve("..", "..", "packages", "geometry", "test", "stand-in-worker", "stand-in-worker.mjs");
// Test machines built from code, for the tests that need a real STEP file.
export const testMachines = path.resolve(".cache", "e2e-test-machines");
// What the speech stand-in "hears" from any recording, so no test loads a speech model.
export const fakeHeard = "The two belts run right to left on top, and the pallets come back underneath.";
// API keys saved by the tests go under this keychain name, never under yours.
export const testKeychain = "Kinemate browser tests";
// The side panel is away on a new computer. The tests go from page to page through it, so each one starts as
// someone who left it open. A test that starts as a new computer starts with no cookies (board.spec.ts).
const leftPanelOpen = { cookies: [{ name: "km-side-panel", value: "open", domain: "127.0.0.1", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const }], origins: [] };

/** What the first helper runs with. A real try starts it again with the same (kinora-real.spec.ts). */
export const firstHelperEnv = {
  KINEMATE_HOME: testHome,
  KINEMATE_USER: "Engineer A",
  KINEMATE_COMPUTER: "Computer A",
  // The stand-in keeps its sessions under the test home, and deleting a chat looks for its
  // session there too, never in your own Claude Code folder.
  ...(!realClaude && { KINEMATE_CLAUDE_PATH: fakeClaude, FAKE_CLAUDE_SESSIONS: path.join(testHome, "claude-sessions"), CLAUDE_CONFIG_DIR: path.join(testHome, "claude") }),
  ...otherAis,
  FAKE_CLAUDE_CASE_FILE: fakeClaudeCase,
  FAKE_CLAUDE_SIGNED_IN: fakeSignedIn,
  BROWSER: fakeBrowser,
  FAKE_BROWSER_RECORD: fakeBrowserRecord,
  FAKE_CLAUDE_SCRIPT: fakeClaudeScript,
  FAKE_CLAUDE_RUN_RECORD: fakeRunRecord,
  KINEMATE_KEYCHAIN_SERVICE: testKeychain,
  KINEMATE_SPEECH_FAKE: fakeHeard,
  KINEMATE_TRASH: standInTrash,
  KINEMATE_TRASH_DIR: testTrashDir,
  KINEMATE_TRASH_FAIL_FILE: fakeTrashFail,
  // No test asks the internet for the list of samples: there is none, as on a computer with no internet.
  KINEMATE_LIBRARY: `http://127.0.0.1:${libraryPort}/list.json`,
  // Offers the languages that aren't finished too, for language.spec.ts. Pages stay in English: the test browser asks for it.
  KINEMATE_DRAFT_LANGUAGES: "1",
};

// CI and `pnpm e2e:slow` build the app themselves, before the tests start.
const built = process.env.CI || process.env.KINEMATE_E2E_BUILT;

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  forbidOnly: !!process.env.CI,
  // All tests share one server and one settings file, so they take turns.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  // The second one watches the time each test takes: see e2e/time-budget.ts.
  reporter: [[process.env.CI ? "github" : "list"], ["./e2e/time-budget.ts"]],
  use: { baseURL: `http://127.0.0.1:${port}`, trace: "retain-on-failure", storageState: leftPanelOpen },
  // Chromium's pretend microphone plays a beep, and the page may use it without asking.
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], permissions: ["microphone"], launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } },
    },
  ],
  // Playwright starts these one after another, so the second one starts after the build.
  webServer: [
    {
      command: built ? `pnpm start --port ${port}` : `pnpm build && pnpm start --port ${port}`,
      url: `http://127.0.0.1:${port}`,
      env: firstHelperEnv,
      // Never reuse a server: one started without KINEMATE_HOME would write your real settings.
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: `pnpm start --port ${secondPort}`,
      url: secondHelper,
      env: { KINEMATE_HOME: secondHome, KINEMATE_USER: "Engineer B", KINEMATE_COMPUTER: "Computer B", KINEMATE_APP_VERSION: secondVersion, KINEMATE_WORKER: standInWorker, STAND_IN_PIDS: standInPids, KINEMATE_TRASH: standInTrash, KINEMATE_TRASH_DIR: testTrashDir, KINEMATE_TRASH_FAIL_FILE: fakeTrashFail },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
