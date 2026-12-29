import { readdir } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defineRoute } from "./define-route";

const handler = vi.fn(async () => ({ workspaces: ["Line"] }));
const route = defineRoute({ handler });

/** Sends a request that names `host`, as a browser does with the address it was given. */
function send(host: string, init: RequestInit = {}) {
  const request = new Request("http://127.0.0.1:3000/api/workspaces", { ...init, headers: { host, ...init.headers } });
  return route(request, { params: Promise.resolve({}) });
}

beforeEach(() => {
  // Next sets PORT to the port the app listens on.
  vi.stubEnv("PORT", "3000");
  handler.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("defineRoute", () => {
  it("answers requests sent to its own address, as 127.0.0.1 or localhost", async () => {
    for (const host of ["127.0.0.1:3000", "localhost:3000"]) {
      const response = await send(host);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ workspaces: ["Line"] });
    }
    const change = await send("127.0.0.1:3000", { method: "POST", headers: { origin: "http://127.0.0.1:3000" } });
    expect(change.status).toBe(200);
  });

  // A web page can point its own name at 127.0.0.1 (DNS rebinding). Its requests then reach this app,
  // but still carry that name, in Host and in Origin.
  it("refuses every request sent to another name or port, reads too, and runs nothing", async () => {
    for (const host of ["rebound.example:3000", "rebound.example", "127.0.0.1:4000", "localhost"]) {
      const read = await send(host);
      expect(read.status).toBe(403);
      expect((await read.json()).error.code).toBe("FORBIDDEN");
    }
    const change = await send("rebound.example:3000", { method: "POST", headers: { origin: "http://rebound.example:3000" } });
    expect(change.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it("answers the extra names in KINEMATE_ALLOWED_HOSTS, and only those", async () => {
    vi.stubEnv("KINEMATE_ALLOWED_HOSTS", "mac.tailnet.ts.net, mac.local:3000");
    for (const host of ["mac.tailnet.ts.net", "mac.local:3000"]) expect((await send(host)).status).toBe(200);
    for (const host of ["other.tailnet.ts.net", "mac.local", ""]) expect((await send(host)).status).toBe(403);
  });
});

it.each([
  ["ENOSPC", "DISK_FULL", "The disk is full. Free up some space, then try again."],
  ["EROFS", "READ_ONLY_DRIVE", "This drive is read-only. Choose a folder on another drive."],
  ["ENOTCONN", "DRIVE_GONE", "The drive stopped answering. Check its connection, then try again."],
])("a helper route that meets %s says what is wrong with the disk", async (code, answered, message) => {
  handler.mockRejectedValueOnce(Object.assign(new Error(`${code}: write '/Users/engineer-a/line'`), { code }));
  const response = await send("127.0.0.1:3000");
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: { code: answered, message } });
});

describe("a helper route that fails for a reason nobody expected", () => {
  it("says what to do next, in words that are true in a browser and in the desktop app, which has no terminal", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    handler.mockRejectedValueOnce(new Error("EIO: i/o error, read"));
    const response = await send("127.0.0.1:3000");
    expect(response.status).toBe(500);
    const { message } = (await response.json()).error;
    expect(message).toContain("Try again");
    expect(message).not.toMatch(/terminal|EIO/);
  });
});

// The proxy leaves /api/ out, so a helper route that skips defineRoute would answer any website.
describe("every helper route", () => {
  it("refuses requests sent to another name, and changes sent by another website", async () => {
    const folder = path.join(import.meta.dirname, "..", "app", "api");
    const files = (await readdir(folder, { recursive: true })).filter((file) => path.basename(file) === "route.ts");
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const methods: Record<string, unknown> = await import(path.join(folder, file));
      for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"].filter((name) => name in methods)) {
        const answer = (init: RequestInit) =>
          (methods[method] as ReturnType<typeof defineRoute>)(new Request("http://127.0.0.1:3000/api/x", { method, ...init }), { params: Promise.resolve({}) });
        const elsewhere = await answer({ headers: { host: "rebound.example:3000" } });
        expect(elsewhere.status, `${method} ${file}`).toBe(403);
        if (method === "GET") continue;
        const crossSite = await answer({ headers: { host: "127.0.0.1:3000", origin: "http://evil.example" } });
        expect(crossSite.status, `${method} ${file}`).toBe(403);
      }
    }
  });
});
