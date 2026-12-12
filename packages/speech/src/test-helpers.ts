import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, vi } from "vitest";

/** Each test keeps its models in its own folder, never your real one, deleted after it. Returns that folder. */
export function useTempHome(): () => string {
  let home = "";
  beforeEach(async () => {
    home = await mkdtemp(path.join(os.tmpdir(), "km-speech-"));
    vi.stubEnv("KINEMATE_HOME", home);
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(home, { recursive: true, force: true });
  });
  return () => home;
}

/** A small web server on this computer, answered by `handle`, for downloads and cloud services. Closed after the test file. */
export async function localServer(handle: (request: IncomingMessage, response: ServerResponse) => void): Promise<string> {
  const server = createServer(handle);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  afterAll(() => new Promise<void>((done) => server.close(() => done())));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
