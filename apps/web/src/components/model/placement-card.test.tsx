import { type PlacementChange, type PlacementChoice, PlacementFile } from "@kinemate/schema";
import { act, useEffect } from "react";
import { expect, it, vi } from "vitest";
import { testPage } from "@/testing/page";
import { usePlacement } from "./placement-card";

vi.mock("@/lib/window-id", () => ({ windowId: () => "this-window" }));

let placement: ReturnType<typeof usePlacement>;
function Stage({ saved }: { saved: PlacementChoice }) {
  const now = usePlacement("placement", { chosen: saved, guess: "z" }, true);
  useEffect(() => void (placement = now));
  return null;
}

it("a placement you saved stays when a page that was read before that save comes after it", async () => {
  /** What placement.json holds after each save. */
  const files: PlacementChoice[] = [];
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    files.push(PlacementFile.parse(JSON.parse(init.body as string).placement));
    return Response.json({});
  });
  const { show } = testPage();
  await show(<Stage saved={{}} />);
  const place = (change: PlacementChange) => act(async () => placement.change(change));
  await place({ up: "y" });
  await place({ front: "-x" });
  await place({ front: "-z" });
  await show(<Stage saved={files[1]} />);
  expect(placement.placed).toEqual({ up: "y", front: "-z" });
  await show(<Stage saved={files[0]} />);
  expect(placement.placed).toEqual({ up: "y", front: "-z" });
});
