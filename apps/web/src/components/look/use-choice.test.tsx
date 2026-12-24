import { Light } from "@kinemate/schema";
import { act, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHistory } from "@/components/model/use-history";
import { testPage } from "@/testing/page";
import { useChoice } from "./use-choice";

vi.mock("@/lib/window-id", () => ({ windowId: () => "this-window" }));

// The brightness was chosen before the scene. The file keeps an order of its own.
const [studio, lab, hall]: Light[] = [{ scene: "studio" }, { brightness: 1.1, scene: "lab" }, { brightness: 1.1, scene: "hall" }];
/** The light in the module's file. */
let file: Light;
let light: ReturnType<typeof useChoice<Light>>;

function Stage({ saved, builds }: { saved: Light; builds: boolean }) {
  const now = useChoice<Light>("look", "light", saved, builds, useHistory(builds));
  useEffect(() => void (light = now));
  return null;
}
const choose = async (next: Light) => {
  await act(async () => light.change(next));
  await act(async () => void (await vi.advanceTimersByTimeAsync(500)));
  expect(file).toEqual(next);
};

beforeEach(() => {
  vi.useFakeTimers();
  file = studio;
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    file = Light.parse(JSON.parse(init.body as string).light);
    return Response.json({});
  });
});
afterEach(() => vi.useRealTimers());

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
