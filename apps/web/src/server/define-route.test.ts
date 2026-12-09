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
afterEach(() => vi.unstubAllEnvs());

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
