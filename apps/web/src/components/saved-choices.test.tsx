import { type AppSettings, DEFAULT_SETTINGS, pinOf, type SettingsChange, withPin } from "@kinemate/schema";
import { act, type ReactNode, useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePins } from "@/hooks/use-pins";
import { testPage } from "@/testing/page";
import { SavedChoices, useSavedChoices, useSentChoices } from "./saved-choices";
import { ShownTheme, useThemeChoice } from "./settings/theme-picker";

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
/** Your menu and Settings › Appearance, both on the page. */
const themes: ReturnType<typeof useThemeChoice>[] = [];
function Menu({ at }: { at: number }) {
  const theme = useThemeChoice();
  useEffect(() => void (themes[at] = theme));
  return null;
}
function Page() {
  const now = { choices: useSavedChoices(), pins: usePins() };
  useEffect(() => void ({ choices, pins } = now));
  return [0, 1].map((at) => <Menu key={at} at={at} />);
}
/** Settings › AI, which is sent with its own switch. */
function Asks({ sent }: { sent: boolean }) {
  const now = useSentChoices({ askBeforeChange: sent });
  useEffect(() => void (choices = now));
  return null;
}
const app = (inside: ReactNode = <Page />, saved = file) => (
  <SavedChoices saved={saved} provider={null}>
    <ShownTheme />
    {inside}
  </SavedChoices>
);
const shownTheme = () => document.documentElement.dataset.theme;

beforeEach(() => {
  file = { ...DEFAULT_SETTINGS, theme: "light" };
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

describe("the theme", () => {
  /** Picks Dark and then System, before the first is saved. `saves` says whether each could be saved. */
  const pickTwo = async (...saves: [boolean, boolean]) => {
    await testPage().show(app());
    for (const theme of ["dark", "system"] as const) await act(async () => void themes[0]!.choose(theme));
    for (const saved of saves) await answer(saved);
  };

  it("stays the newer choice when an older one could not be saved", async () => {
    await pickTwo(false, true);
    expect(file.theme).toBe("system");
    expect([themes[0]!.theme, shownTheme()]).toEqual(["system", "system"]);
  });

  it("goes back to the saved one when two quick choices both fail, and says why", async () => {
    await pickTwo(false, false);
    expect([themes[0]!.theme, shownTheme()]).toEqual(["light", "light"]);
    expect(themes[0]!.error).toBe("The theme was not saved. The disk is full.");
  });

  it("is the same in your menu and in Settings", async () => {
    await testPage().show(app());
    await act(async () => void themes[0]!.choose("dark"));
    await answer(true);
    expect([themes[1]!.theme, shownTheme()]).toEqual(["dark", "dark"]);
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
    await show(app(undefined, { ...file, pinned: ["a"] }));
    expect(["a", "b"].map(pins.isPinned)).toEqual([true, true]);
    await answer(true);
    expect(pins.isPinned("b")).toBe(true);
  });
});

describe("whether Kinora asks before it changes the motion", () => {
  it("shows as you left it when you come back to its page while it is being saved", async () => {
    const { show } = testPage();
    const sent = file;
    await show(app(<Asks sent />, sent));
    await act(async () => void choices.choose({ askBeforeChange: false }));
    await show(app(null, sent));
    await show(app(<Asks sent />, sent));
    expect(choices.choices.askBeforeChange).toBe(false);
    await answer(true);
    expect(choices.choices.askBeforeChange).toBe(false);
  });

  it("shows what you chose in another window", async () => {
    const { show } = testPage();
    const sent = file;
    await show(app(null, sent));
    await show(app(<Asks sent={false} />, sent));
    expect(choices.choices.askBeforeChange).toBe(false);
  });

  it("leaves every other choice as it is when its page comes", async () => {
    file = { ...file, models: { "claude-code": "claude-haiku-5-5" }, pinned: ["a"] };
    const { show } = testPage();
    await show(app());
    const before = choices.choices;
    await show(app(<Asks sent={false} />));
    expect(choices.choices).toEqual({ ...before, askBeforeChange: false });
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
