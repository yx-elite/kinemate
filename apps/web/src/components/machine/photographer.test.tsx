import type { LookFile } from "@kinemate/schema";
import type { PreviewHandle, PreviewState } from "@kinemate/viewer";
import { act, type Ref, useEffect, useImperativeHandle, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testPage } from "@/testing/page";
import type { Job } from "./photographer";
import { SAMPLE_REVISION } from "./test-revision";

const previewHarness = {
  mounts: 0,
  nextOutcome: new Map<string, "ready" | "failed">(),
  blobFor: new Map<string, Blob>(),
  deferred: new Map<string, () => void>(),
  /** The models whose picture fails, as when the browser has no memory left for it. */
  throws: new Set<string>(),
  stageModel: "",
};

vi.mock("@kinemate/viewer", () => ({
  ModelPreview({ src, onState, ref }: { src: string; onState?: (state: PreviewState) => void; ref?: Ref<PreviewHandle> }) {
    const [target, setTarget] = useState({ src, token: 0 });
    if (target.src !== src) setTarget({ src, token: target.token + 1 });
    const [shown, setShown] = useState<{ token: number; state: PreviewState }>({ token: -1, state: "loading" });
    const state = shown.token === target.token ? shown.state : "loading";

    useEffect(() => {
      previewHarness.mounts += 1;
    }, []);

    useImperativeHandle(ref, () => ({
      pose: () => ({ position: [1, 1, 1], target: [0, 0, 0] }),
      snapshotBlob: async () => {
        if (previewHarness.throws.has(previewHarness.stageModel)) throw new Error("No memory.");
        return previewHarness.blobFor.get(previewHarness.stageModel) ?? new Blob([previewHarness.stageModel], { type: "image/webp" });
      },
    }) as unknown as PreviewHandle);

    const { src: loadSrc, token: loadToken } = target;
    useEffect(() => {
      let live = true;
      const finish = () => {
        if (!live) return;
        const outcome = previewHarness.nextOutcome.get(loadSrc) ?? "ready";
        if (outcome === "ready") previewHarness.stageModel = loadSrc;
        setShown({ token: loadToken, state: outcome });
      };
      if (previewHarness.deferred.has(loadSrc)) previewHarness.deferred.set(loadSrc, finish);
      else queueMicrotask(finish);
      return () => {
        live = false;
      };
    }, [loadSrc, loadToken]);

    useEffect(() => onState?.(state), [state, onState]);
    return null;
  },
}));

const { Photographer } = await import("./photographer");

const look: LookFile = { format: 1 };

const makeJob = (key: string, src: string, updatedAt = "t1"): Job => ({
  key,
  updatedAt,
  stamp: `${key}:${updatedAt}`,
  src,
  revision: SAMPLE_REVISION,
  look,
});

describe("Photographer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("devicePixelRatio", 1);
    previewHarness.mounts = 0;
    previewHarness.nextOutcome.clear();
    previewHarness.blobFor.clear();
    previewHarness.deferred.clear();
    previewHarness.throws.clear();
    previewHarness.stageModel = "";
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const setupPage = () => {
    testPage();
    const doc = globalThis.document as unknown as Record<string, unknown>;
    const makeNode = (tag: string) => ({
      nodeType: 1,
      nodeName: tag.toUpperCase(),
      tagName: tag.toUpperCase(),
      namespaceURI: "http://www.w3.org/1999/xhtml",
      ownerDocument: doc,
      textContent: "",
      firstChild: null,
      lastChild: null,
      style: {},
      setAttribute() {},
      removeAttribute() {},
      appendChild() {},
      removeChild() {},
      insertBefore() {},
      addEventListener() {},
      removeEventListener() {},
    });
    doc.createElement = makeNode;
    let root: import("react-dom/client").Root | undefined;
    const container = makeNode("div") as unknown as Element;
    return {
      show: (node: React.ReactNode) =>
        act(async () => {
          root ??= (await import("react-dom/client")).createRoot(container);
          root.render(node);
        }),
      unmount: () => act(async () => root?.unmount()),
    };
  };

  it("reuses one ModelPreview mount across different srcs, same src, and failed loads", async () => {
    const page = setupPage();
    const shots: Array<{ key: string; updatedAt: string; text: string | null }> = [];
    const onShot = (job: Job, blob: Blob | null) => {
      void (async () => {
        shots.push({ key: job.key, updatedAt: job.updatedAt, text: blob ? await blob.text() : null });
      })();
    };

    // Job 1: src A
    await page.show(<Photographer job={makeJob("w/m1", "/a.glb", "t1")} onShot={onShot} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(shots).toEqual([{ key: "w/m1", updatedAt: "t1", text: "/a.glb" }]);
    expect(previewHarness.mounts).toBe(1);

    // Job 2: SAME src A (e.g. look edit) — must shoot immediately without waiting for a reload event.
    await page.show(<Photographer job={makeJob("w/m1", "/a.glb", "t2")} onShot={onShot} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(shots).toHaveLength(2);
    expect(shots[1]).toEqual({ key: "w/m1", updatedAt: "t2", text: "/a.glb" });
    expect(previewHarness.mounts).toBe(1);

    // Job 3: src B fails — must report null without hanging.
    previewHarness.nextOutcome.set("/bad.glb", "failed");
    await page.show(<Photographer job={makeJob("w/m2", "/bad.glb", "t1")} onShot={onShot} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(shots).toHaveLength(3);
    expect(shots[2]).toEqual({ key: "w/m2", updatedAt: "t1", text: null });
    expect(previewHarness.mounts).toBe(1);

    // Job 4: src C succeeds after failure on the exact same mount.
    await page.show(<Photographer job={makeJob("w/m3", "/c.glb", "t1")} onShot={onShot} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(shots).toHaveLength(4);
    expect(shots[3]).toEqual({ key: "w/m3", updatedAt: "t1", text: "/c.glb" });
    expect(previewHarness.mounts).toBe(1);
    await page.unmount();
  });

  it("gives no picture when taking it fails, so the next machine gets its turn", async () => {
    const page = setupPage();
    const onShot = vi.fn();
    previewHarness.throws.add("/a.glb");
    await page.show(<Photographer job={makeJob("w/m1", "/a.glb")} onShot={onShot} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(onShot).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ key: "w/m1" }), null);
    await page.unmount();
  });

  it("drops a stale in-flight capture when replaced by a newer job", async () => {
    const page = setupPage();
    const shots: string[] = [];

    await page.show(<Photographer job={makeJob("w/m1", "/a.glb", "t1")} onShot={(j) => shots.push(j.key)} />);
    // Advance only partway through `rested()` so job 1 is mid-flight.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });
    // Replace with job 2 before job 1 finishes.
    await page.show(<Photographer job={makeJob("w/m2", "/b.glb", "t1")} onShot={(j) => shots.push(j.key)} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    expect(shots).toEqual(["w/m2"]);
    await page.unmount();
  });

  it("waits for A to reload when returning to A after an interrupted B load", async () => {
    const page = setupPage();
    const shots: Array<{ key: string; text: string | null }> = [];
    const onShot = (job: Job, blob: Blob | null) => {
      void (async () => {
        shots.push({ key: job.key, text: blob ? await blob.text() : null });
      })();
    };

    // 1. Load A and finish.
    await page.show(<Photographer job={makeJob("w/a", "/a.glb", "t1")} onShot={onShot} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(shots).toEqual([{ key: "w/a", text: "/a.glb" }]);

    // 2. Start loading B (held) and simulate stage swapping its active model to B before setShown commits.
    previewHarness.deferred.set("/b.glb", () => undefined);
    await page.show(<Photographer job={makeJob("w/b", "/b.glb", "t1")} onShot={onShot} />);
    previewHarness.stageModel = "/b.glb";

    // 3. Interrupt B with A again (also held until we release it). Must NOT shoot B prematurely!
    previewHarness.deferred.set("/a.glb", () => undefined);
    await page.show(<Photographer job={makeJob("w/a", "/a.glb", "t2")} onShot={onShot} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(shots).toHaveLength(1);

    // 4. Release A's reload -> now it shoots A, never B.
    await act(async () => {
      previewHarness.deferred.get("/a.glb")?.();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(shots).toEqual([
      { key: "w/a", text: "/a.glb" },
      { key: "w/a", text: "/a.glb" },
    ]);
    await page.unmount();
  });
});
