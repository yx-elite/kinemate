import { type AppSettings, DEFAULT_SETTINGS, pinOf, type SettingsChange, withPin } from "@kinemate/schema";
import { act, useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePins } from "@/hooks/use-pins";
import { testPage } from "@/testing/page";
import { SavedChoices, useSavedChoices } from "./saved-choices";

const said = vi.hoisted(() => ({ error: vi.fn() }));
const place = vi.hoisted(() => ({ path: "/settings/ai" }));
vi.mock("sonner", () => ({ toast: said }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }), usePathname: () => place.path }));

/** settings.json, and how the next saves go: each one waits for its answer, true for saved. */
let file: AppSettings;
let answers: ((saved: boolean) => void)[];
/** Answers the oldest save that waits, once it was sent. */
const answer = (saved: boolean) => act(async () => (await vi.waitFor(() => answers[0] ?? Promise.reject(new Error("no save waits"))), answers.shift()!(saved)));

let choices: ReturnType<typeof useSavedChoices>;
let pins: ReturnType<typeof usePins>;
function Page() {
  const now = { choices: useSavedChoices(), pins: usePins() };
  useEffect(() => void ({ choices, pins } = now));
  return null;
}
const app = (saved = file) => (
  <SavedChoices saved={saved} provider={null}>
    <Page />
  </SavedChoices>
);

beforeEach(() => {
  file = { ...DEFAULT_SETTINGS };
  answers = [];
  place.path = "/settings/ai";
  said.error.mockReset();
  vi.stubGlobal("fetch", async (_: string, { body }: { body: string }) => {
    const { pin, ...change } = JSON.parse(body) as SettingsChange;
    if (!(await new Promise<boolean>((done) => answers.push(done)))) return Response.json({ error: { code: "SETTINGS", message: "The disk is full." } }, { status: 500 });
    file = { ...file, ...change, ...(pin && { pinned: withPin(file.pinned, pin) }) } as AppSettings;
    return Response.json(file);
  });
});

describe("a pin", () => {
  it("that wasn't saved goes back and says why, also when a second pin came after it", async () => {
    await testPage().show(app());
    await act(async () => void pins.toggle("a"));
    await act(async () => void pins.toggle("b"));
    expect(["a", "b"].map(pins.isPinned)).toEqual([true, true]);
    await answer(false);
    await answer(true);
    expect(file.pinned).toEqual(["b"]);
    expect(["a", "b"].map(pins.isPinned)).toEqual([false, true]);
    expect(said.error).toHaveBeenCalledExactlyOnceWith("Not saved. The disk is full.");
    // It is no word about another choice, such as See-through.
    expect(choices.errors.seeThrough).toBeUndefined();
  });

  it("goes with its module, so a new module of the same name isn't pinned", async () => {
    const infeed = pinOf("w", "infeed");
    file = { ...file, pinned: [infeed, "b"] };
    const { show } = testPage();
    await show(app());
    expect(pins.isPinned(infeed)).toBe(true);
    // The helper takes the pin of a deleted module off, and the page is read again.
    file = { ...file, pinned: ["b"] };
    await show(app());
    expect([infeed, "b"].map(pins.isPinned)).toEqual([false, true]);
  });

  it("you just made stays when a page read before it comes", async () => {
    const { show } = testPage();
    await show(app());
    await act(async () => void pins.toggle("b"));
    await show(app({ ...file, pinned: ["a"] }));
    expect(["a", "b"].map(pins.isPinned)).toEqual([true, true]);
    await answer(true);
    expect(pins.isPinned("b")).toBe(true);
  });
});

it("why a choice was not saved is gone on the next page", async () => {
  const { show } = testPage();
  await show(app());
  await act(async () => void choices.choose({ textSize: "larger" }));
  await answer(false);
  expect(choices.errors.textSize).toBe("The disk is full.");
  place.path = "/";
  await show(app());
  expect(choices.errors.textSize).toBeUndefined();
});
