import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect } from "@playwright/test";
import { startProgram, type StartedProgram } from "@kinemate/programs";

/** Starts one more helper on `port`, as another person on another computer, with settings of its own in `home` and `env` beside them. The test that starts it stops it. */
export async function startHelper(port: number, home: string, env: Record<string, string>): Promise<StartedProgram> {
  await rm(home, { recursive: true, force: true });
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, "settings.json"), JSON.stringify({ format: 1, provider: null, defaultFolder: null, theme: "system", recentWorkspaces: [], welcomed: true }));
  // Node runs Next.js straight, because Windows can't start `pnpm` without a shell.
  const next = path.resolve("node_modules", "next", "dist", "bin", "next");
  const started = await startProgram(process.execPath, [next, "start", "-H", "127.0.0.1", "--port", String(port)], {
    env: { ...process.env, KINEMATE_HOME: home, ...env },
    errorLog: path.join(home, "helper.log"),
  });
  await expect.poll(() => fetch(`http://127.0.0.1:${port}`).then((answer) => answer.ok, () => false), { timeout: 60_000 }).toBe(true);
  return started;
}
