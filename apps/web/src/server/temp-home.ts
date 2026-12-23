// eslint-disable-next-line no-restricted-imports -- only tests use this file, and their folders are their own
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, vi } from "vitest";

/**
 * Gives each test of a route its own folder for Kinemate's settings, never your real one, and the port the routes
 * answer on. Answers with how to ask for the folder of the test that runs. A `beforeEach` after it finds the folder there.
 */
export function tempHome(): () => string {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(path.join(os.tmpdir(), "km-home-"));
    vi.stubEnv("KINEMATE_HOME", home);
    vi.stubEnv("PORT", "3000");
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(home, { recursive: true, force: true });
  });
  return () => home;
}
