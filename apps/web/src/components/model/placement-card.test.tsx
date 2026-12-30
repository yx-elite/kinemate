import { type PlacementChange, type PlacementChoice, PlacementFile } from "@kinemate/schema";
import { act, useEffect } from "react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { openPage } from "@/testing/open-page";
import { testPage } from "@/testing/page";
import { usePlacement } from "./placement-card";

vi.mock("@/lib/window-id", () => ({ windowId: () => "this-window" }));
const said = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn() }));
vi.mock("sonner", () => ({ toast: said }));

/** What placement.json holds after each save. */
let files: PlacementChoice[];
/** The saves sent and not answered yet: each lands, or is refused. */
let waiting: { lands: () => void; isRefused: () => void }[];
let placement: ReturnType<typeof usePlacement>;
function Stage({ saved, builds = true, on }: { saved: PlacementChoice; builds?: boolean; on?: string }) {
  const now = usePlacement("placement", { chosen: saved, guess: "z", on }, builds);
  useEffect(() => void (placement = now));
  return null;
}
const change = (made: PlacementChange) => act(async () => void placement.change(made));
/** Answers the save that was sent first. */
const answer = (how: "lands" | "isRefused") => act(async () => waiting.shift()![how]());
const place = async (made: PlacementChange) => {
  await change(made);
  await answer("lands");
};

beforeEach(() => {
  files = [];
  waiting = [];
  said.error.mockReset();
  vi.stubGlobal("fetch", (_: string, init: RequestInit) => {
    const placed = PlacementFile.parse(JSON.parse(init.body as string).placement);
    return new Promise<Response>((resolve) =>
      waiting.push({
        lands: () => (files.push(placed), resolve(Response.json({}))),
        isRefused: () => resolve(Response.json({ error: { code: "NOT_BUILDER", message: "Engineer B builds now." } }, { status: 409 })),
      }),
    );
  });
});

it("a placement you saved stays when a page that was read before that save comes after it", async () => {
  const { show } = testPage();
  await show(<Stage saved={{}} />);
  await place({ up: "y" });
  await place({ front: "-x" });
  await place({ front: "-z" });
  await show(<Stage saved={files[1]!} />);
  expect(placement.placed).toEqual({ up: "y", front: "-z" });
  await show(<Stage saved={files[0]!} />);
  expect(placement.placed).toEqual({ up: "y", front: "-z" });
});

it("the second of two quick changes is saved too when you close the window before the first one is", async () => {
  onTestFinished(() => void vi.unstubAllGlobals());
  const saved = { chosen: {}, guess: "z" } as const;
  const page = await openPage(() => usePlacement("placement", saved, true));
  await page.does(() => void page.now.change({ up: "y" }));
  await page.does(() => void page.now.change({ front: "-x" }));
  expect(waiting).toHaveLength(1);
  await page.does(() => window.dispatchEvent(new Event("pagehide")));
  // Only what was sent by now still arrives.
  await page.does(() => waiting.at(-1)!.lands());
  expect(files).toMatchObject([{ up: "y", front: "-x" }]);
});

describe("two quick changes of the placement", () => {
  const twoChanges = async () => {
    const { show } = testPage();
    await show(<Stage saved={{ up: "z", front: "+x" }} />);
    await change({ front: "-x" });
    await change({ front: "+y" });
    return show;
  };

  it("go back to the saved placement when both are refused, which then follows the next builder", async () => {
    const show = await twoChanges();
    await answer("isRefused");
    await answer("isRefused");
    expect(placement.placed).toEqual({ up: "z", front: "+x" });
    expect(said.error).toHaveBeenCalledWith("Engineer B builds now.");
    await show(<Stage saved={{ up: "z", front: "-y" }} builds={false} />);
    expect(placement.placed.front).toBe("-y");
  });

  it("are saved one after another, so the file ends with the last, as the page shows", async () => {
    await twoChanges();
    expect(waiting).toHaveLength(1);
    await answer("isRefused");
    expect(placement.placed.front).toBe("+y");
    await answer("lands");
    expect([files.at(-1)?.front, placement.placed.front]).toEqual(["+y", "+y"]);
  });
});

it("a placement you tried goes back to the saved one once you start building, and is never saved", async () => {
  const { show } = testPage();
  await show(<Stage saved={{ up: "z", front: "+x" }} builds={false} />);
  await change({ front: "-x" });
  expect(placement.placed.front).toBe("-x");
  await show(<Stage saved={{ up: "z", front: "+x" }} />);
  expect(placement.placed.front).toBe("+x");
  // The next change starts from the saved one.
  await place({ floor: 20 });
  expect(files).toEqual([{ format: 1, up: "z", front: "+x", floor: 20 }]);
});

it("a rewind shows the placement it brought back, also the one the page was sent before you changed it", async () => {
  const { show } = testPage();
  await show(<Stage saved={{}} on="first" />);
  await place({ up: "y" });
  await show(<Stage saved={{}} on="second" />);
  expect(placement.placed).toMatchObject({ up: "z" });
});
