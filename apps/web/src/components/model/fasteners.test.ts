import { FastenerList } from "@kinemate/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moduleChanged } from "@/lib/module-signals";
import { openPage } from "@/testing/open-page";
import { useFasteners } from "./fasteners";
import { useHistory } from "./use-history";

/** The list of fasteners in the module's cache, or null while it can't be read, as on a network drive that is away for a moment. */
let list: FastenerList | null;
const found = (...names: string[]) => FastenerList.parse({ format: 1, parts: names.map((name) => ({ name, paths: [`Line/${name}`], found: "sure", marked: null })) });

/** The 3D stage of someone who watches while a teammate builds. */
const stage = () => openPage(() => useFasteners("fasteners", "made", useHistory(false)));

beforeEach(() => {
  list = found("M8");
  vi.stubGlobal("fetch", async () => (list ? Response.json(list) : Response.json({ error: { code: "DISK", message: "The drive did not answer." } }, { status: 500 })));
});
afterEach(() => vi.unstubAllGlobals());

describe("a list of fasteners that can't be read", () => {
  it("leaves the fasteners hidden that were, until the next read", async () => {
    const page = await stage();
    expect(page.now.paths).toEqual(["Line/M8"]);
    list = null;
    await page.does(moduleChanged);
    expect(page.now.paths).toEqual(["Line/M8"]);
    list = found("M8", "Washer");
    await page.does(moduleChanged);
    expect(page.now.paths).toEqual(["Line/M8", "Line/Washer"]);
  });

  it("hides nothing when none was read before, and the model still shows", async () => {
    list = null;
    expect((await stage()).now).toMatchObject({ ready: true, paths: [] });
  });
});

it("a window that closes sends the answers that wait for the one on its way", async () => {
  const last: unknown[] = [];
  vi.stubGlobal("fetch", async (_: string, init?: RequestInit) => {
    if (init?.keepalive) last.push(JSON.parse(String(init.body)).answers);
    // The first answer never lands: the drive is slow.
    return init?.method === "POST" ? new Promise<Response>(() => {}) : Response.json(list);
  });
  list = found("M8", "Washer", "Pin");
  const page = await stage();
  const closes = () => page.does(() => window.dispatchEvent(new Event("pagehide")));
  await page.does(() => void page.now.mark(["Line/M8"], false));
  await closes();
  expect(last).toEqual([]);
  await page.does(() => void page.now.mark(["Line/Washer"], false));
  await page.does(() => void page.now.mark(["Line/Pin"], false));
  await closes();
  expect(last).toEqual([[{ path: "Line/Washer", fastener: false }, { path: "Line/Pin", fastener: false }]]);
});
