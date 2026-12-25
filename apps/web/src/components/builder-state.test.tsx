import { act, startTransition, use, useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testPage } from "@/testing/page";
import { BuilderProvider, useBuilder } from "./builder-state";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/window-id", () => ({ windowId: () => "this-window" }));

const lock = { format: 1, token: "6f1b0c1e-8f0a-4c53-9d59-0f4d6c1f2a10", builder: { user: "ana", computer: "Mac" }, since: "2026-12-24T08:00:00.000Z", takenOverFrom: null };
/** The helper: who builds as this window sees it, and the look in the module's file. */
const helper = { kind: "mine-other-window", look: "old" };
let builder: ReturnType<typeof useBuilder>;
/** Every look the page showed while this window could change it. */
let changeable: string[];

function Stage({ look }: { look: string }) {
  const now = useBuilder();
  useEffect(() => {
    builder = now;
    if (now.canEdit) changeable.push(look);
  });
  return null;
}
/** The module's page as Next.js draws it: `refresh` reads it from the helper again, and the old one stays until `arrives`. */
function ModulePage() {
  const [sent, setSent] = useState<string | Promise<string>>("old");
  useEffect(() => void router.refresh.mockImplementation(() => startTransition(() => setSent(new Promise((arrive) => (arrives = () => arrive(helper.look)))))), []);
  return (
    <BuilderProvider workspaceId="w" moduleId="m">
      <Stage look={typeof sent === "string" ? sent : use(sent)} />
    </BuilderProvider>
  );
}
let arrives: () => void;
const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  router.refresh.mockReset();
  Object.assign(helper, { kind: "mine-other-window", look: "old" });
  changeable = [];
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    if (path.endsWith("/changed")) return Response.json({ changedAt: helper.look === "old" ? "2026-12-24T09:00:00.000Z" : "2026-12-24T09:05:00.000Z" });
    if (init?.method === "POST") helper.kind = "mine";
    return Response.json({ kind: helper.kind, lock });
  });
});
afterEach(() => vi.useRealTimers());

describe("Build in this window, right after a save in your other window", () => {
  it("opens for changes only with the look that was saved there", async () => {
    await testPage().show(<ModulePage />);
    await later(3100);
    helper.look = "new";
    await act(async () => builder.act("take"));
    // The page is slow to come. The lock is asked again meanwhile, and says you build.
    await later(7000);
    expect(builder.canEdit).toBe(false);
    expect(builder.busy).toBe(true);
    await act(async () => arrives());
    expect(builder.canEdit).toBe(true);
    expect(builder.busy).toBe(false);
    expect(new Set(changeable)).toEqual(new Set(["new"]));
  });

  it("stays closed when someone else took over before the page came", async () => {
    await testPage().show(<ModulePage />);
    await later(3100);
    await act(async () => builder.act("take"));
    helper.kind = "theirs-alive";
    await later(3100);
    await act(async () => arrives());
    expect(builder.view?.kind).toBe("theirs-alive");
    expect(changeable).toEqual([]);
  });
});

it("a window that builds already opens for changes at once", async () => {
  helper.kind = "mine";
  await testPage().show(<ModulePage />);
  expect(builder.canEdit).toBe(true);
  expect(router.refresh).not.toHaveBeenCalled();
});
