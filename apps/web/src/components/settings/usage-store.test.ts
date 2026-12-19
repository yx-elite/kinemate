import type { ChosenUsage, ProviderKind } from "@kinemate/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The helper as the screens ask it: each read of the usage waits until the test answers it, for the AI chosen then. */
const asked: { path: string; answer: (as?: ProviderKind) => void; fail: () => void }[] = [];
let chosen: ProviderKind = "claude-code";

vi.mock("@/lib/api", () => ({
  api: {
    get: (path: string) => {
      const kind = chosen;
      return new Promise((resolve, reject) =>
        asked.push({ path, answer: (as = kind) => resolve(path === "usage" ? { ...summary(as), provider: as } : { provider: as, planLimit: true, plan: plan(as), withKey: false, exactCost: true }), fail: () => reject(new Error("no answer")) }),
      );
    },
  },
}));

const total = { runs: 0, usd: 0, tokens: { in: 0, out: 0, cacheRead: 0, cacheWrite: 0 }, estimated: 0, unpriced: 0 };
/** A summary that says whose it is by its number of runs today. */
const summary = (kind: ProviderKind): Omit<ChosenUsage, "provider"> => ({ today: { ...total, runs: kind.length }, week: total, month: total, recent: [], limits: [] });

/** A plan that says whose it is. */
const plan = (kind: ProviderKind) => ({ plan: `${kind} plan`, email: `${kind}@example.org`, limits: [], extraUsage: null });

/** Answers every read asked so far, newest first, as a slow helper might. */
async function answerNewestFirst() {
  for (const { answer } of asked.splice(0).reverse()) answer();
  await new Promise((resolve) => setTimeout(resolve));
}

describe("the usage every screen shares", () => {
  let store: typeof import("./usage-store");
  beforeEach(async () => {
    vi.resetModules();
    asked.length = 0;
    chosen = "claude-code";
    store = await import("./usage-store");
  });

  it("shares one read on its way between screens that ask at once", async () => {
    void store.readUsage();
    void store.readUsage();
    expect(asked.map(({ path }) => path)).toEqual(["usage", "usage/account"]);
  });

  it("reads the new AI after a switch, even while a read for the old one is on its way", async () => {
    void store.readUsage();
    chosen = "codex";
    const refreshed = store.readUsage(true);
    // The old read answers last: its numbers must not take the new ones' place.
    const [oldSummary, oldAccount, ...fresh] = asked.splice(0);
    for (const { answer } of fresh) answer();
    await refreshed;
    oldSummary.answer();
    oldAccount.answer();
    await answerNewestFirst();
    expect(store.usageNow()).toMatchObject({ provider: "codex", plan: plan("codex"), summary: summary("codex") });
  });

  it("shows the new AI's plan by itself after a switch, though the page was drawn again while its read was on its way", async () => {
    // Settings saved the new AI, and its read started; then the page was drawn again for it, with no plan.
    void store.readUsage();
    await answerNewestFirst();
    chosen = "codex";
    void store.readUsage(true);
    const onItsWay = asked.splice(0);
    store.offerUsage({ provider: "codex", planLimit: true, withKey: false, exactCost: true, summary: summary("codex"), at: Date.now() + 1000 });
    expect(store.usageNow()).toMatchObject({ provider: "codex", plan: undefined });
    // The read on its way answers first; the one the page asked for is slower still.
    for (const { answer } of onItsWay) answer();
    await new Promise((resolve) => setTimeout(resolve));
    expect(store.usageNow()).toMatchObject({ provider: "codex", plan: plan("codex") });
    // And the page asked for one of its own, so a plan never waits for the next minute.
    expect(asked.map(({ path }) => path)).toEqual(["usage", "usage/account"]);
  });

  it("joins the read the first screen started when the page's own read came before it, so a Settings load reads the usage once", async () => {
    const start = { provider: "claude-code" as const, planLimit: true, withKey: false, exactCost: true, summary: summary("claude-code"), at: Date.now() - 1000 };
    // The first screen to show the usage reads it at once; then it takes in what the page was drawn with.
    void store.readUsage();
    store.offerUsage(start);
    expect(store.usageNow()).toMatchObject({ provider: "claude-code", plan: undefined });
    expect(asked.map(({ path }) => path)).toEqual(["usage", "usage/account"]);
    // That one read brings the plan.
    await answerNewestFirst();
    expect(store.usageNow()).toMatchObject({ provider: "claude-code", plan: plan("claude-code") });
  });

  it("stops reading every minute and on focus once the last screen that shows the usage goes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const window = new EventTarget();
    vi.stubGlobal("window", window);
    vi.stubGlobal("document", { visibilityState: "visible" });
    try {
      const first = store.subscribeUsage(() => {});
      const second = store.subscribeUsage(() => {});
      // Both screens share one read.
      expect(asked).toHaveLength(2);
      await answerNewestFirst();
      // While one screen still shows it, each minute and the window coming back read again.
      first();
      vi.advanceTimersByTime(60_000);
      expect(asked).toHaveLength(2);
      await answerNewestFirst();
      window.dispatchEvent(new Event("focus"));
      expect(asked).toHaveLength(2);
      await answerNewestFirst();
      // Once the last one goes, nothing reads.
      second();
      vi.advanceTimersByTime(5 * 60_000);
      window.dispatchEvent(new Event("focus"));
      expect(asked).toHaveLength(0);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("takes in the page's own read only when it is newer than the last", async () => {
    const start = { provider: "codex" as const, planLimit: false, withKey: true, exactCost: false, summary: summary("codex"), at: Date.now() + 1000 };
    void store.readUsage();
    await answerNewestFirst();
    store.offerUsage(start);
    expect(store.usageNow()).toMatchObject({ provider: "codex", withKey: true, plan: undefined });
    store.offerUsage({ ...start, provider: "claude-code", at: 0 });
    expect(store.usageNow().provider).toBe("codex");
  });

  it("reads both again when a switch landed between them, so the runs and the account are of one AI", async () => {
    const read = store.readUsage();
    const [summaryRead, accountRead] = asked.splice(0);
    // The summary was read for Claude, then the switch to Codex saved, then the account read.
    summaryRead.answer("claude-code");
    accountRead.answer("codex");
    await new Promise((resolve) => setTimeout(resolve));
    expect(asked.map(({ path }) => path)).toEqual(["usage", "usage/account"]);
    for (const { answer } of asked.splice(0)) answer("codex");
    await read;
    expect(store.usageNow()).toMatchObject({ provider: "codex", summary: summary("codex"), plan: plan("codex") });
    expect(store.usageNow().summary).not.toHaveProperty("provider");
  });

  it("keeps the last whole read when one half of a read after a switch fails, so no AI shows another's runs", async () => {
    void store.readUsage();
    await answerNewestFirst();
    chosen = "codex";
    const read = store.readUsage(true);
    const [summaryRead, accountRead] = asked.splice(0);
    summaryRead.fail();
    accountRead.answer();
    await read;
    expect(store.usageNow()).toMatchObject({ provider: "claude-code", summary: summary("claude-code"), plan: plan("claude-code") });
  });

  it("takes only the plan from an older read of the same AI, and keeps the newer runs", async () => {
    const read = store.readUsage();
    const newer = { ...summary("claude-code"), month: { ...total, runs: 7 } };
    const at = Date.now() + 1000;
    store.offerUsage({ provider: "claude-code", planLimit: true, withKey: false, exactCost: true, summary: newer, at });
    await answerNewestFirst();
    await read;
    expect(store.usageNow()).toMatchObject({ provider: "claude-code", summary: newer, plan: plan("claude-code"), at });
  });
});
