import { describe, expect, it } from "vitest";
import { afterClose, closeTab, followDisk, type ModuleTab, openTab, orderTabs, parseTabs, type Tabs, tabKey, tabOf, visit } from "./tabs";

const tab = (module: string, workspace = "w1"): ModuleTab => ({ workspace, module, name: module.toUpperCase(), workspaceName: "Line", href: `/workspaces/${workspace}/modules/${module}` });
const of = (...modules: string[]): Tabs => ({ tabs: modules.map((module) => tab(module)), home: "/" });
const names = (state: Tabs) => state.tabs.map((each) => each.module);

describe("tabs", () => {
  it("finds the tab of an address: a module's pages are its tab, the rest is Home", () => {
    expect(["/", "/settings/ai", "/workspaces/w1", "/workspaces/w1/modules/infeed", "/workspaces/w1/modules/infeed/model?view=motion", "/workspaces/w1/modules/f%C3%B6rderband/versions"].map(tabOf)).toEqual([null, null, null, "w1/infeed", "w1/infeed", "w1/förderband"]);
  });

  it("opens a new tab after the one you came from, and at the end when you came from Home", () => {
    expect(names(openTab(of("a", "b", "c"), tab("x"), "w1/a"))).toEqual(["a", "x", "b", "c"]);
    expect(names(openTab(of("a", "b", "c"), tab("x"), null))).toEqual(["a", "b", "c", "x"]);
  });

  it("opens no second tab for a module, and takes its new names", () => {
    const state = of("a", "b");
    expect(openTab(state, tab("a"), "w1/b")).toBe(state);
    const renamed = openTab(state, { ...tab("a"), name: "Infeed 2", href: "/elsewhere" }, null);
    expect(renamed.tabs[0]).toEqual({ ...tab("a"), name: "Infeed 2" });
  });

  it("remembers where each tab was", () => {
    const state = visit(visit(of("a"), "/workspaces/w1/modules/a/model?view=look"), "/settings/ai");
    expect(state.tabs[0].href).toBe("/workspaces/w1/modules/a/model?view=look");
    expect(state.home).toBe("/settings/ai");
    // The page of a module with no tab changes nothing.
    expect(visit(state, "/workspaces/w1/modules/zzz")).toBe(state);
  });

  it("closes a tab and shows the one on its right, else on its left, else Home", () => {
    const state = { ...of("a", "b", "c"), home: "/settings" };
    expect(afterClose(state, "w1/b")).toBe(tab("c").href);
    expect(afterClose(state, "w1/c")).toBe(tab("b").href);
    expect(afterClose({ ...of("a"), home: "/settings" }, "w1/a")).toBe("/settings");
    expect(names(closeTab(state, "w1/b"))).toEqual(["a", "c"]);
    expect(closeTab(state, "w1/zzz")).toBe(state);
  });

  it("orders the tabs as a drag left them", () => {
    expect(names(orderTabs(of("a", "b", "c"), ["w1/c", "w1/a", "w1/b"]))).toEqual(["c", "a", "b"]);
    const state = of("a", "b");
    expect(orderTabs(state, ["w1/a", "w1/b"])).toBe(state);
  });

  it("follows the disk: renames, closes the tabs of what is gone, keeps those of a workspace that is away", () => {
    const state: Tabs = { tabs: [tab("a"), tab("b"), tab("c", "w2"), tab("d", "w3")], home: "/" };
    const next = followDisk(state, [
      { id: "w1", name: "Line 2", problem: null, modules: [{ id: "a", name: "Alpha" }] },
      { id: "w2", name: "Away", problem: "The folder is not there.", modules: [] },
    ]);
    expect(next.tabs).toEqual([{ ...tab("a"), name: "Alpha", workspaceName: "Line 2" }, tab("c", "w2")]);
    // A tab opened after the list was asked for stays, whatever the list says.
    expect(names(followDisk(of("a", "new"), [{ id: "w1", name: "Line", problem: null, modules: [] }], ["w1/a"]))).toEqual(["new"]);
    const same = of("a");
    expect(followDisk(same, [{ id: "w1", name: "Line", problem: null, modules: [{ id: "a", name: "A" }] }])).toBe(same);
  });

  it("reads kept tabs, and gives only Home for damaged text", () => {
    const state = { ...of("a", "b"), home: "/settings" };
    expect(parseTabs(JSON.stringify(state))).toEqual(state);
    expect(parseTabs(null)).toEqual({ tabs: [], home: "/" });
    expect(parseTabs("{oops")).toEqual({ tabs: [], home: "/" });
    // A module twice, an address of another module, and a Home address that is a module's are dropped.
    const odd = { tabs: [tab("a"), tab("a"), { ...tab("b"), href: "https://example.com" }], home: tab("a").href };
    expect(parseTabs(JSON.stringify(odd))).toEqual(of("a"));
    // A Home address a browser reads as another site goes back to Home.
    for (const away of ["//example.com", "/\\example.com"]) expect(parseTabs(JSON.stringify({ tabs: [], home: away })).home).toBe("/");
    expect(tabKey(tab("a"))).toBe("w1/a");
  });
});
