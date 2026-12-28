import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fakeBrowserRecord, fakeClaudeCase, fakeClaudeScript, fakeRunRecord, fakeSignedIn, fakeTrashFail, secondHome, testHome, testTrashDir, testWorkspaces } from "../playwright.config";
import { forgetTestKey } from "./provider";

export default async function globalSetup() {
  await rm(testHome, { recursive: true, force: true });
  await rm(secondHome, { recursive: true, force: true });
  await rm(testWorkspaces, { recursive: true, force: true });
  await rm(testTrashDir, { recursive: true, force: true });
  for (const file of [fakeClaudeCase, fakeSignedIn, fakeBrowserRecord, fakeClaudeScript, fakeRunRecord, fakeTrashFail]) await rm(file, { force: true });
  await forgetTestKey();
  // Both helpers start past the welcome page. The welcome tests bring it back for themselves.
  for (const home of [testHome, secondHome]) {
    await mkdir(home, { recursive: true });
    await writeFile(path.join(home, "settings.json"), JSON.stringify({ format: 1, provider: null, defaultFolder: null, theme: "system", recentWorkspaces: [], welcomed: true }));
  }
}
