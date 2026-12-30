import { Light } from "@kinemate/schema";
import { act, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHistory } from "@/components/model/use-history";
import { openPage } from "@/testing/open-page";
import { testPage } from "@/testing/page";
import { useChoice } from "./use-choice";

const said = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("sonner", () => ({ toast: said }));
vi.mock("@/lib/window-id", () => ({ windowId: () => "this-window" }));

// The brightness was chosen before the scene. The file keeps an order of its own.
const [studio, lab, hall]: Light[] = [{ scene: "studio" }, { brightness: 1.1, scene: "lab" }, { brightness: 1.1, scene: "hall" }];
/** The light in the module's file. */
let file: Light;
/** Whether the helper refuses each of the next saves, in order, as after a teammate took over. */
let refused: boolean[];
let light: ReturnType<typeof useChoice<Light>>;

function Stage({ saved, builds }: { saved: Light; builds: boolean }) {
  const now = useChoice<Light>({ path: "look" }, "light", saved, builds, useHistory(builds));
  useEffect(() => void (light = now));
  return null;
}
/** The page of someone who builds, on one switch of the module. */
function Switched({ on, saved }: { on: string; saved: Light }) {
  const now = useChoice<Light>({ path: "look", on }, "light", saved, true, useHistory(true));
  useEffect(() => void (light = now));
  return null;
}
/** Longer than a change waits before it is saved. */
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(500)));
const choose = async (next: Light) => {
  await act(async () => light.change(next));
  await settle();
  expect(file).toEqual(next);
};

beforeEach(() => {
  vi.useFakeTimers();
  file = studio;
  refused = [];
  said.error.mockReset();
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    if (refused.shift()) return Response.json({ error: { code: "NOT_BUILDER", message: "Engineer B builds now." } }, { status: 409 });
    file = Light.parse(JSON.parse(init.body as string).light);
    return Response.json({});
  });
});
afterEach(() => vi.useRealTimers());

describe("a change you make while the save before it is on its way", () => {
  /** You chose the lab, whose save the slow helper hasn't answered, and then the hall, `ago` ms before you close the window. */
  const closedAfter = async (ago: number) => {
    const sent: string[] = [];
    const page = await openPage(() => useChoice<Light>({ path: "look" }, "light", studio, true, useHistory(true)));
    vi.stubGlobal("fetch", (_: string, { body, keepalive }: RequestInit) => {
      sent.push(`${JSON.parse(body as string).light.scene}${keepalive ? " as the window closes" : ""}`);
      return new Promise(() => {});
    });
    for (const [next, wait] of [[lab, 500], [hall, ago]] as const) {
      await page.does(() => page.now.change(next));
      await page.does(() => vi.advanceTimersByTime(wait));
    }
    await page.does(() => window.dispatchEvent(new Event("pagehide")));
    return sent;
  };

  beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }));
  afterEach(() => vi.unstubAllGlobals());

  it.each([100, 500])("is sent when you close the window %i ms later", async (ago) => {
    expect(await closedAfter(ago)).toEqual(["lab", "hall as the window closes"]);
  });
});

it("a change goes with the switch its page showed, also when the module is switched before it is sent", async () => {
  const { show } = testPage();
  const sent: string[] = [];
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string).on);
    return Response.json({});
  });
  await show(<Switched on="first" saved={studio} />);
  await act(async () => light.change(lab));
  // Such as Restore, pressed right after the change.
  await show(<Switched on="second" saved={hall} />);
  await settle();
  await act(async () => light.change(studio));
  await settle();
  expect(sent).toEqual(["first", "second"]);
});

describe("a page that was read before your last save and comes after it", () => {
  /** You build, and chose the lab and then the hall. Each was saved. */
  const afterTwoSaves = async () => {
    const { show } = testPage();
    await show(<Stage saved={studio} builds />);
    await choose(lab);
    await choose(hall);
    return show;
  };

  it("never brings the look from before that save back", async () => {
    const show = await afterTwoSaves();
    // Such as Back from Motion to Look, pressed while the last change was being saved.
    await show(<Stage saved={Light.parse(lab)} builds />);
    expect(light.chosen).toEqual(hall);
    await choose({ ...light.chosen, brightness: 1.2 });
    expect(file).toEqual({ scene: "hall", brightness: 1.2 });
  });

  it("still shows what the next builder put back, once you stopped building", async () => {
    const show = await afterTwoSaves();
    await show(<Stage saved={studio} builds={false} />);
    await show(<Stage saved={lab} builds={false} />);
    expect(light.chosen).toEqual(lab);
    // Building comes back to this window in the same moment as the page that holds their last save.
    await show(<Stage saved={hall} builds />);
    expect(light.chosen).toEqual(hall);
  });
});

describe("a change that was not saved", () => {
  it("goes back to the saved look, which then follows the next builder, and your next change keeps theirs", async () => {
    const { show } = testPage();
    await show(<Stage saved={studio} builds />);
    // Engineer B just took over. This page hears of it a moment later.
    refused = [true];
    await act(async () => light.change(lab));
    await settle();
    expect(light).toMatchObject({ chosen: studio, state: "saved" });
    expect(said.error).toHaveBeenCalledExactlyOnceWith("Engineer B builds now.");

    await show(<Stage saved={studio} builds={false} />);
    file = hall;
    await show(<Stage saved={hall} builds={false} />);
    expect(light.chosen).toEqual(hall);
    await show(<Stage saved={hall} builds />);
    await choose({ ...light.chosen, brightness: 1.2 });
    expect(file).toEqual({ scene: "hall", brightness: 1.2 });
  });

  it("stays while a newer change of yours is on its way, as that one holds it too", async () => {
    const { show } = testPage();
    await show(<Stage saved={studio} builds />);
    refused = [true, false];
    await act(async () => light.change(lab));
    // The first is on its way when the second is made.
    await act(async () => void (await vi.advanceTimersByTimeAsync(399)));
    await act(async () => {
      vi.advanceTimersByTime(1);
      light.change(hall);
    });
    expect(light).toMatchObject({ chosen: hall, state: "saving" });
    await settle();
    expect(light).toMatchObject({ chosen: hall, state: "saved" });
    expect(file).toEqual(hall);
  });
});

describe("a look you tried while you didn't build", () => {
  const tried = async () => {
    const { show } = testPage();
    await show(<Stage saved={studio} builds={false} />);
    await act(async () => light.change(lab));
    expect(light).toMatchObject({ chosen: lab, state: "trying" });
    return show;
  };

  it("goes back to the saved one once you start building, and is never saved", async () => {
    const show = await tried();
    await show(<Stage saved={studio} builds />);
    expect(light).toMatchObject({ chosen: studio, state: "saved" });
    await settle();
    expect(file).toEqual(studio);
  });

  it("goes back to the one the builder before you saved last, and later follows the next builder again", async () => {
    const show = await tried();
    await show(<Stage saved={hall} builds />);
    expect(light).toMatchObject({ chosen: hall, state: "saved" });
    await show(<Stage saved={hall} builds={false} />);
    await show(<Stage saved={studio} builds={false} />);
    expect(light.chosen).toEqual(studio);
  });
});

it("a rewind shows the light it brought back at once, also one this window saved over before, and your next change goes on from there", async () => {
  const { show } = testPage();
  await show(<Switched on="first" saved={studio} />);
  await choose(lab);
  await choose(hall);
  // The page was sent the studio last, and is sent it again.
  await show(<Switched on="second" saved={{ ...studio }} />);
  expect(light).toMatchObject({ chosen: studio, state: "saved" });
  await choose(lab);
  await show(<Switched on="third" saved={hall} />);
  expect(light.chosen).toEqual(hall);
});
