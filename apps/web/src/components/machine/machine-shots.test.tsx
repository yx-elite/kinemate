import type { ModuleSummary } from "@kinemate/schema";
import { act, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testPage } from "@/testing/page";
import type { Job } from "./photographer";
import { SAMPLE_REVISION } from "./test-revision";

let currentPath = "/workspaces/ws";
let photographerMounts = 0;
let photographerUnmounts = 0;
let pendingShot: { job: Job; finish: (blob: Blob | null) => void } | null = null;
let inFlightMeta = 0;
let maxConcurrentMeta = 0;
const keptByKey = new Map<string, { stamp: string; updatedAt: string; picture: Blob }>();

vi.mock("next/navigation", () => ({
  usePathname: () => currentPath,
}));

vi.mock("next/dynamic", () => ({
  default: () =>
    function MockPhotographer({ job, onShot }: { job: Job | null; onShot: (job: Job, picture: Blob | null) => void }) {
      useEffect(() => {
        photographerMounts += 1;
        return () => {
          photographerUnmounts += 1;
        };
      }, []);
      useEffect(() => {
        if (!job) return;
        pendingShot = { job, finish: (blob) => onShot(job, blob) };
      }, [job, onShot]);
      return null;
    },
}));

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(async (path: string) => {
      if (path.endsWith("/revisions")) {
        inFlightMeta += 1;
        maxConcurrentMeta = Math.max(maxConcurrentMeta, inFlightMeta);
        await new Promise((done) => setTimeout(done, 15));
        inFlightMeta -= 1;
        return [SAMPLE_REVISION];
      }
      if (path.endsWith("/look")) return {};
      throw new Error(`unexpected ${path}`);
    }),
  },
}));

vi.mock("./shot-store", () => ({
  keptShot: vi.fn(async (key: string) => keptByKey.get(key) ?? null),
  keepShot: vi.fn(async (key: string, entry: { stamp: string; updatedAt: string; picture: Blob }) => {
    keptByKey.set(key, entry);
  }),
}));

const { ShotMaker, useMachineShot } = await import("./machine-shots");

const mod = (id: string, updatedAt = "2026-01-01T00:00:00Z"): ModuleSummary => ({
  id,
  name: id,
  revision: "rev-01",
  updatedAt,
});

describe("ShotMaker", () => {
  let createUrl: ReturnType<typeof vi.spyOn>;
  let revokeUrl: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    currentPath = "/workspaces/ws";
    photographerMounts = 0;
    photographerUnmounts = 0;
    pendingShot = null;
    inFlightMeta = 0;
    maxConcurrentMeta = 0;
    keptByKey.clear();
    let seq = 0;
    createUrl = vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:shot-${++seq}`);
    revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  });

  afterEach(() => {
    createUrl.mockRestore();
    revokeUrl.mockRestore();
  });

  function renderTiles(page: ReturnType<typeof testPage>, modules: ModuleSummary[], seen: Map<string, string | null | undefined>) {
    function Tile({ module }: { module: ModuleSummary }) {
      seen.set(module.id, useMachineShot("ws", module));
      return null;
    }
    return page.show(
      <>
        <ShotMaker />
        {modules.map((m) => (
          <Tile key={m.id} module={m} />
        ))}
      </>,
    );
  }

  it("checks metadata in parallel, reuses one Photographer, and unmounts when idle or on /compare", async () => {
    const page = testPage();
    const seen = new Map<string, string | null | undefined>();
    const modules = [mod("m1"), mod("m2"), mod("m3")];
    const renderAll = () => renderTiles(page, modules, seen);

    await renderAll();
    await act(async () => {
      await new Promise((done) => setTimeout(done, 40));
    });

    // Metadata checks ran concurrently and mounted Photographer once.
    expect(maxConcurrentMeta).toBeGreaterThanOrEqual(2);
    expect(photographerMounts).toBe(1);
    expect(photographerUnmounts).toBe(0);
    expect(pendingShot?.job.key).toBe("ws/m1");

    // Navigate to /compare: ShotMaker pauses and unmounts Photographer immediately.
    currentPath = "/workspaces/ws/modules/m1/compare";
    await renderAll();
    expect(photographerUnmounts).toBe(1);

    // Return to workspace: resumes, shoots all three on one mount, then unmounts when idle.
    currentPath = "/workspaces/ws";
    await renderAll();
    await act(async () => {
      await new Promise((done) => setTimeout(done, 40));
    });
    expect(photographerMounts).toBe(2);

    for (const expected of ["ws/m1", "ws/m2", "ws/m3"]) {
      expect(pendingShot?.job.key).toBe(expected);
      await act(async () => {
        pendingShot!.finish(new Blob([expected], { type: "image/webp" }));
      });
    }

    // One persistent mount handled all 3 shots and then unmounted when idle.
    expect(photographerMounts).toBe(2);
    expect(photographerUnmounts).toBe(2);
    expect(seen.get("m1")).toMatch(/^blob:/);
    expect(seen.get("m2")).toMatch(/^blob:/);
    expect(seen.get("m3")).toMatch(/^blob:/);
  });

  it("never mounts Photographer when IndexedDB already has a matching shot", async () => {
    const page = testPage();
    keptByKey.set("ws/cached", { stamp: "s", updatedAt: "2026-01-01T00:00:00Z", picture: new Blob(["ok"], { type: "image/webp" }) });
    let result: string | null | undefined;
    function Tile() {
      result = useMachineShot("ws", mod("cached"));
      return null;
    }

    await page.show(
      <>
        <ShotMaker />
        <Tile />
      </>,
    );
    await act(async () => {
      await new Promise((done) => setTimeout(done, 30));
    });

    expect(result).toMatch(/^blob:/);
    expect(photographerMounts).toBe(0);
  });

  it("ignores stale onShot callbacks after pausing for /compare and recovers shot on stamp match", async () => {
    const page = testPage();
    const seen = new Map<string, string | null | undefined>();
    const m = mod("stale-mod", "2026-01-01T00:00:00Z");
    await renderTiles(page, [m], seen);
    await act(async () => {
      await new Promise((done) => setTimeout(done, 40));
    });
    const staleFinish = pendingShot!.finish;

    // Navigate to /compare, then fire the stale callback from before unmount: must be ignored.
    currentPath = "/workspaces/ws/modules/stale-mod/compare";
    await renderTiles(page, [m], seen);
    await act(async () => {
      staleFinish(new Blob(["stale"], { type: "image/webp" }));
    });
    expect(seen.get("stale-mod")).toBeUndefined();
    expect(keptByKey.has("ws/stale-mod")).toBe(false);

    // Stamp-match recovery when IndexedDB holds a valid shot with older updatedAt: creates 1 blob URL, no Photographer mount.
    currentPath = "/workspaces/ws";
    const stamp = JSON.stringify([SAMPLE_REVISION.id, SAMPLE_REVISION.model.madeAt, SAMPLE_REVISION.placement, undefined, undefined]);
    keptByKey.set("ws/stamp-mod", { stamp, updatedAt: "2025-12-31T00:00:00Z", picture: new Blob(["kept"], { type: "image/webp" }) });
    createUrl.mockClear();
    const mountsBefore = photographerMounts;
    await renderTiles(page, [mod("stamp-mod", "2026-01-02T00:00:00Z")], seen);
    await act(async () => {
      await new Promise((done) => setTimeout(done, 40));
    });
    expect(seen.get("stamp-mod")).toMatch(/^blob:/);
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(photographerMounts).toBe(mountsBefore);
  });
});
