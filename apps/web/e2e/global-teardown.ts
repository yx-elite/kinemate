import { rm } from "node:fs/promises";
import path from "node:path";
import { fakeClaudeCase, secondHome, testHome } from "../playwright.config";
import { forgetTestKey } from "./provider";

export default async function globalTeardown() {
  await rm(fakeClaudeCase, { force: true });
  // The local copies of every imported STEP file, some of them hundreds of MB.
  for (const home of [testHome, secondHome]) await rm(path.join(home, "cache"), { recursive: true, force: true });
  await forgetTestKey();
}
