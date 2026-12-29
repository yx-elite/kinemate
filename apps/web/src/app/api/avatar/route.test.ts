import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const call = (query: string, host = "127.0.0.1:3000") =>
  GET(new Request(`http://127.0.0.1:3000/api/avatar${query}`, { headers: { host } }), {
    params: Promise.resolve({}),
  });

describe("GET /api/avatar", () => {
  beforeEach(() => {
    vi.stubEnv("PORT", "3000");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns a cacheable SVG for a valid seed and colour", async () => {
    const res = await call("?seed=ana&colour=2");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
    expect(res.headers.get("cache-control")).toContain("immutable");
    expect(res.headers.get("content-security-policy")).toContain("sandbox");
    const svg = await res.text();
    expect(svg).toContain("<svg");

    const again = await call("?seed=ana&colour=2");
    expect(await again.text()).toBe(svg);
  });

  it("rejects out-of-range colours, empty seeds, and foreign hosts", async () => {
    expect((await call("?seed=&colour=0")).status).toBe(400);
    expect((await call("?seed=ana&colour=")).status).toBe(400);
    expect((await call("?seed=ana&colour=99")).status).toBe(400);
    expect((await call("?seed=ana&colour=-1")).status).toBe(400);
    expect((await call("?seed=ana&colour=0", "evil.example:3000")).status).toBe(403);
  });
});
