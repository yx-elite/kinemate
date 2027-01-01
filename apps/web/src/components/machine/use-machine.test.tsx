import { cyclesOf } from "@kinemate/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { testPage } from "@/testing/page";
import { SAMPLE_REVISION } from "./test-revision";

const fetched: string[] = [];
const revisions = [SAMPLE_REVISION];
const motion = {
  format: 1,
  belts: [{ id: "b1", name: "Belt", parts: ["p1"], direction: [1, 0, 0], surface: 100 }],
  groups: [],
  stations: [],
  steps: [{ id: "s1", do: "run", belt: "b1", start: { first: true }, time: 1 }],
};

vi.mock("@/lib/api", () => ({
  api: {
    get: vi.fn(async (path: string) => {
      fetched.push(path);
      if (path.endsWith("/revisions")) return revisions;
      if (path.endsWith("/look")) return {};
      if (path.endsWith("/cycles")) return motion;
      if (path.endsWith("/versions")) return { live: null, versions: [] };
      throw new Error(`unexpected ${path}`);
    }),
  },
}));

const { useMachine, useMachineLook } = await import("./use-machine");

describe("useMachineLook", () => {
  beforeEach(() => {
    fetched.length = 0;
  });

  it("fetches only revisions and look and does not poison useMachine cache", async () => {
    const page = testPage();
    let seenLook: ReturnType<typeof useMachineLook>;
    let seenFull: ReturnType<typeof useMachine>;

    function LookUser() {
      seenLook = useMachineLook("ws", { id: "mod-1", updatedAt: "u1" });
      return null;
    }
    function FullUser() {
      seenFull = useMachine("ws", { id: "mod-1", updatedAt: "u1" });
      return null;
    }

    await page.show(<LookUser />);
    expect(fetched).toEqual(["workspaces/ws/modules/mod-1/revisions", "workspaces/ws/modules/mod-1/look"]);
    expect(seenLook?.shown?.id).toBe("rev01");

    fetched.length = 0;
    await page.show(<FullUser />);
    // Full reader still fetches its own cache entry and gets the real motion.
    expect(fetched).toHaveLength(4);
    expect(cyclesOf(seenFull?.motion ?? null)[0]?.steps).toHaveLength(1);
  });
});
