import { rm } from "node:fs/promises";
import { fakeClaudeCase } from "../playwright.config";
import { forgetTestKey } from "./provider";

export default async function globalTeardown() {
  await rm(fakeClaudeCase, { force: true });
  await forgetTestKey();
}
