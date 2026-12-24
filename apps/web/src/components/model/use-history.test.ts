import type { TreeNode } from "@kinemate/schema";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openPage } from "@/testing/open-page";
import { useHiddenParts } from "./use-hidden-parts";
import { useHistory } from "./use-history";

afterEach(() => void vi.unstubAllGlobals());

describe("Undo of the parts you hid", () => {
  const nodes = ["Line", "Line/Door", "Line/Lid"].map((path) => ({ path, name: path, parent: path === "Line" ? null : "Line", kind: path === "Line" ? "assembly" : "part" })) as unknown as TreeNode[];
  const groups = { fasteners: [], sizes: new Map<string, number>() };

  it("waits while another STEP file is on the stage, and shows the part again once you are back", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => void kept.set(key, text) });
    const stage = { file: "rev02" };
    const page = await openPage(() => {
      const history = useHistory(true);
      return { history, hiding: useHiddenParts(stage.file, nodes, groups, history) };
    });
    const show = async (revision: string) => {
      stage.file = revision;
      await page.draws();
    };
    const [undo, redo] = (["undo", "redo"] as const).map((way) => () => page.does(() => page.now.history[way]())) as [() => Promise<void>, () => Promise<void>];
    await page.does(() => page.now.hiding.toggle(["Line/Door"]));
    await page.does(() => page.now.hiding.showOnly("Line/Lid"));

    // On another STEP file the button is off, and a key pressed there does nothing here.
    await show("rev01");
    const off = !page.now.history.canUndo;
    await undo();
    await show("rev02");
    await undo();
    expect(page.now.hiding.only).toBe(null);
    expect(page.now.hiding.isHidden("Line/Door")).toBe(true);
    await undo();
    expect(page.now.hiding.isHidden("Line/Door")).toBe(false);
    expect(off).toBe(true);
    await redo();
    expect(page.now.hiding.isHidden("Line/Door")).toBe(true);

    // What you hide on the other file has its own step, which never stands in the way here.
    await show("rev01");
    await page.does(() => page.now.hiding.toggle(["Line/Lid"]));
    await show("rev02");
    await undo();
    expect(page.now.hiding.isHidden("Line/Door")).toBe(false);
    await show("rev01");
    await undo();
    expect(page.now.hiding.isHidden("Line/Lid")).toBe(false);
  });
});
