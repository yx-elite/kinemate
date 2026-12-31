import type { KinoraSigns } from "@kinemate/schema";
import { act } from "react";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { testPage } from "@/testing/page";
import { LooksAtMachine } from "./kinora-sign";

const place = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => place.path }));

/** What the helper says of each machine, whether it can be told something, and what it was told. */
let signs: KinoraSigns;
let answers: boolean;
let looked: string[];
/** Runs once the helper was asked for the signs, before its answer is there. */
let asked: () => void;

const infeed = { workspace: "w1", module: "infeed", sign: "done" } as const;
const lift = { workspace: "w1", module: "lift", sign: "bad" } as const;
const passes = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

// One clock for all tests: the page's reads remember when the last one was.
beforeAll(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }));
afterAll(() => void vi.useRealTimers());
beforeEach(() => {
  [signs, answers, looked, asked] = [[infeed, lift], true, [], () => {}];
});

async function openAt(path: string) {
  const page = testPage();
  const goTo = async (to: string) => {
    place.path = to;
    await page.show(<LooksAtMachine key="page" />);
  };
  vi.stubGlobal("location", { get pathname() { return place.path; } });
  vi.stubGlobal("fetch", async (address: string, init?: RequestInit) => {
    if (init?.method !== "POST") {
      const now = signs;
      asked();
      return Response.json(now);
    }
    looked.push(address);
    if (!answers) throw new TypeError("Failed to fetch");
    signs = signs.filter(({ module }) => !address.includes(`/${module}/`));
    return Response.json(null);
  });
  await goTo(path);
  await passes(500);
  return goTo;
}
const show = (shown: boolean) => {
  Object.assign(document, { hidden: !shown });
  document.dispatchEvent(new Event("visibilitychange"));
};

const INFEED = "/workspaces/w1/modules/infeed";
const LOOKED = "/api/workspaces/w1/modules/infeed/ai/looked";

it("tells the helper that you look at a machine Kinora is done on, once, also when you come from another page", async () => {
  const goTo = await openAt("/");
  expect(looked).toEqual([]);
  await goTo(INFEED);
  await passes(500);
  expect(looked).toEqual([LOOKED]);
  await passes(20_000);
  expect(looked).toEqual([LOOKED]);
  expect(signs).toEqual([lift]);
});

it("tells it again while the helper doesn't answer, until you leave the machine", async () => {
  answers = false;
  const goTo = await openAt(INFEED);
  await passes(5_500);
  expect(looked).toEqual([LOOKED, LOOKED]);
  await goTo("/");
  await passes(20_000);
  expect(looked).toEqual([LOOKED, LOOKED]);
});

it("says nothing while the window is hidden, also when it hid during a read, and tells it once it shows again", async () => {
  asked = () => Object.assign(document, { hidden: true });
  await openAt(INFEED);
  await passes(20_000);
  expect(looked).toEqual([]);
  asked = () => {};
  show(true);
  await passes(500);
  expect(looked).toEqual([LOOKED]);
});
