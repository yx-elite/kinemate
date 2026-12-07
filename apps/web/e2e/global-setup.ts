import { rm } from "node:fs/promises";
import { secondHome, testHome, testWorkspaces } from "../playwright.config";

export default async function globalSetup() {
  await rm(testHome, { recursive: true, force: true });
  await rm(secondHome, { recursive: true, force: true });
  await rm(testWorkspaces, { recursive: true, force: true });
}
