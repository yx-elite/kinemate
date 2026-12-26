import { describe, expect, it } from "vitest";
import { afterClose, changeGroup, closeTabs, followDisk, groupByWorkspace, groupTab, type ModuleTab, moveItem, newGroup, openTab, parseTabs, pinTab, sortTabs, stripOf, type Tabs, tabKey, tabOf, ungroup, visit } from "./tabs";

const tab = (module: string, workspace = "w1"): ModuleTab => ({ workspace, module, name: module.toUpperCase(), workspaceName: "Line", href: `/workspaces/${workspace}/modules/${module}` });
const of = (...modules: string[]): Tabs => ({ tabs: modules.map((module) => tab(module)), groups: [], home: "/" });
const names = (state: Tabs) => state.tabs.map((each) => each.module);
/** The tabs as you read them: "*a" is pinned, and "g:b" is in group g. */
const read = (state: Tabs) => state.tabs.map((each) => `${each.pinned ? "*" : ""}${each.group ? `${each.group}:` : ""}${each.module}`).join(" ");
/** Tabs a to e, with b and c in group g. */
const grouped = () => groupTab(newGroup(of("a", "b", "c", "d", "e"), "w1/b", "g", "Infeed"), "w1/c", "g");

describe("tabs", () => {
  it("finds the tab of an address: a module's pages are its tab, the rest has none", () => {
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

  it("closes a tab and shows the one on its right, else on its left, else the last page with no tab", () => {
    const state = { ...of("a", "b", "c"), home: "/settings" };
    expect(afterClose(state, "w1/b")).toBe(tab("c").href);
    expect(afterClose(state, "w1/c")).toBe(tab("b").href);
    expect(afterClose({ ...of("a"), home: "/settings" }, "w1/a")).toBe("/settings");
    expect(names(closeTabs(state, ["w1/b"]))).toEqual(["a", "c"]);
    expect(closeTabs(state, ["w1/zzz"])).toBe(state);
    // Closed together with the ones beside it, the nearest one left shows.
    expect(afterClose(state, "w1/b", ["w1/b", "w1/c"])).toBe(tab("a").href);
  });

  it("moves a tab to where a drag left it", () => {
    expect(names(moveItem(of("a", "b", "c"), "w1/c", ["w1/c", "w1/a", "w1/b"]))).toEqual(["c", "a", "b"]);
    const state = of("a", "b");
    expect(moveItem(state, "w1/a", ["w1/a", "w1/b"])).toBe(state);
  });

  it("keeps pinned tabs first and in no group", () => {
    const state = pinTab(pinTab(grouped(), "w1/c", true), "w1/e", true);
    expect(read(state)).toBe("*c *e a g:b d");
    // A drag never puts another tab before them, nor a pinned one after the others.
    expect(read(moveItem(state, "w1/d", ["w1/d", "w1/c", "w1/e", "w1/a", "group:g", "w1/b"]))).toBe("*c *e d a g:b");
    expect(read(moveItem(state, "w1/c", ["w1/e", "w1/a", "group:g", "w1/b", "w1/d", "w1/c"]))).toBe("*e *c a g:b d");
    // Let go, a tab is the first of the others. One opened from a pinned tab comes after them all.
    expect(read(pinTab(state, "w1/c", false))).toBe("*e c a g:b d");
    expect(read(openTab(state, tab("x"), "w1/c"))).toBe("*c *e x a g:b d");
  });

  it("keeps a group's tabs side by side, and forgets a group with no tabs", () => {
    const state = grouped();
    expect(read(state)).toBe("a g:b g:c d e");
    expect(read(groupTab(state, "w1/e", "g"))).toBe("a g:b g:c g:e d");
    expect(read(groupTab(state, "w1/b", null))).toBe("a g:c b d e");
    // A tab opened from one in the group joins it.
    expect(read(openTab(state, tab("x"), "w1/b"))).toBe("a g:b g:x g:c d e");
    expect(closeTabs(state, ["w1/b", "w1/c"]).groups).toEqual([]);
    expect(read(ungroup(state, "g"))).toBe("a b c d e");
  });

  it("shows a folded group as its name and the tab you look at", () => {
    const row = (state: Tabs, active: string | null, held: string | null = null) => stripOf(state, active, held).map((item) => item.key);
    expect(row(grouped(), null)).toEqual(["w1/a", "group:g", "w1/b", "w1/c", "w1/d", "w1/e"]);
    const folded = changeGroup(grouped(), "g", { folded: true });
    expect(row(folded, null)).toEqual(["w1/a", "group:g", "w1/d", "w1/e"]);
    expect(row(folded, "w1/c")).toEqual(["w1/a", "group:g", "w1/c", "w1/d", "w1/e"]);
    // In your hand a group is its name alone, and its tabs come along.
    expect(row(grouped(), "w1/c", "group:g")).toEqual(["w1/a", "group:g", "w1/d", "w1/e"]);
  });

  it("lets a drag put a tab in a group and take it out, and moves a whole group", () => {
    const state = grouped();
    const drag = (held: string, ...order: string[]) => read(moveItem(state, held, order.map((key) => (key === "g" ? "group:g" : `w1/${key}`))));
    // Between two tabs of the group, and right after its name, a tab joins it.
    expect(drag("w1/d", "a", "g", "b", "d", "c", "e")).toBe("a g:b g:d g:c e");
    expect(drag("w1/a", "g", "a", "b", "c", "d", "e")).toBe("g:a g:b g:c d e");
    // At its end it stands beside it, and a tab of the group stays in it.
    expect(drag("w1/a", "g", "b", "c", "a", "d", "e")).toBe("g:b g:c a d e");
    expect(drag("w1/b", "a", "g", "c", "b", "d", "e")).toBe("a g:c g:b d e");
    // Before the name, or past the next tab, a tab leaves the group.
    expect(drag("w1/b", "a", "b", "g", "c", "d", "e")).toBe("a b g:c d e");
    expect(drag("w1/c", "a", "g", "b", "d", "c", "e")).toBe("a g:b d c e");
    // The whole group goes along with its name, and never into the middle of another group.
    expect(drag("group:g", "a", "d", "g", "e")).toBe("a d g:b g:c e");
    const two = newGroup(newGroup(state, "w1/d", "h", "Outfeed"), "w1/e", "i", "Lift");
    const both = groupTab(two, "w1/e", "h");
    expect(read(moveItem(both, "group:g", ["w1/a", "group:h", "w1/d", "group:g", "w1/e"]))).toBe("a h:d h:e g:b g:c");
  });

  it("leaves a folded group's tabs in their order while you drag another one", () => {
    const folded = changeGroup(grouped(), "g", { folded: true });
    // You look at b, so the row still shows it.
    const drag = (held: string, ...order: string[]) => read(moveItem(folded, held, order.map((key) => (key === "g" ? "group:g" : `w1/${key}`))));
    expect(drag("w1/e", "a", "g", "b", "e", "d")).toBe("a g:b g:c e d");
    expect(drag("w1/a", "g", "a", "b", "d", "e")).toBe("g:b g:c a d e");
    // The one in your hand goes where you put it.
    expect(drag("w1/b", "a", "g", "d", "b", "e")).toBe("a g:c d b e");
  });

  it("groups loose tabs by workspace, and leaves your own groups and single tabs", () => {
    const state: Tabs = { tabs: [tab("a"), tab("x", "w2"), tab("b"), tab("y", "w3"), tab("z", "w2"), { ...tab("p", "w2"), pinned: true }], groups: [], home: "/" };
    const next = groupByWorkspace(state);
    expect(read(next)).toBe("*p w1:a w1:b w2:x w2:z y");
    expect(next.groups.map(({ name, hue }) => [name, hue])).toEqual([["Line", "blue"], ["Line", "coral"]]);
    // A later tab of the workspace joins its group. A tab in a group of your own stays there.
    expect(read(groupByWorkspace(openTab(next, tab("c"), null)))).toBe("*p w1:a w1:b w1:c w2:x w2:z y");
    expect(read(groupByWorkspace(grouped()))).toBe("w1:a w1:d w1:e g:b g:c");
  });

  it("sorts by name, inside groups too, and leaves the pinned ones", () => {
    const state = groupTab(newGroup(of("lift 10", "lift 2", "zed", "axis", "belt"), "w1/zed", "g", "Infeed"), "w1/axis", "g");
    expect(read(sortTabs(state))).toBe("belt g:axis g:zed lift 2 lift 10");
    expect(read(sortTabs(pinTab(state, "w1/lift 10", true)))).toBe("*lift 10 belt g:axis g:zed lift 2");
  });

  it("follows the disk: renames, closes the tabs of what is gone, keeps those of a workspace or module that can't be read now", () => {
    const state: Tabs = { tabs: [tab("a"), tab("b"), tab("c", "w2"), tab("d", "w3"), tab("e")], groups: [], home: "/" };
    const next = followDisk(state, [
      { id: "w1", name: "Line 2", problem: null, broken: [{ folder: "e" }], modules: [{ id: "a", name: "Alpha" }] },
      { id: "w2", name: "Away", problem: "The folder is not there.", broken: [], modules: [] },
    ]);
    expect(next.tabs).toEqual([{ ...tab("a"), name: "Alpha", workspaceName: "Line 2" }, tab("c", "w2"), tab("e")]);
    // A tab opened after the list was asked for stays, whatever the list says.
    expect(names(followDisk(of("a", "new"), [{ id: "w1", name: "Line", problem: null, broken: [], modules: [] }], ["w1/a"]))).toEqual(["new"]);
    const same = of("a");
    expect(followDisk(same, [{ id: "w1", name: "Line", problem: null, broken: [], modules: [{ id: "a", name: "A" }] }])).toBe(same);
  });

  it("reads kept tabs, and gives none for damaged text", () => {
    const state = { ...of("a", "b"), home: "/settings" };
    expect(parseTabs(JSON.stringify(state))).toEqual(state);
    expect(parseTabs(null)).toEqual({ tabs: [], groups: [], home: "/" });
    expect(parseTabs("{oops")).toEqual({ tabs: [], groups: [], home: "/" });
    // Tabs kept before there were groups.
    expect(parseTabs(JSON.stringify({ tabs: [tab("a")], home: "/" }))).toEqual(of("a"));
    // A module twice, an address of another module, and a Home address that is a module's are dropped.
    const odd = { tabs: [tab("a"), tab("a"), { ...tab("b"), href: "https://example.com" }], home: tab("a").href };
    expect(parseTabs(JSON.stringify(odd))).toEqual(of("a"));
    // A Home address a browser reads as another site goes back to Home.
    for (const away of ["//example.com", "/\\example.com"]) expect(parseTabs(JSON.stringify({ tabs: [], home: away })).home).toBe("/");
    expect(tabKey(tab("a"))).toBe("w1/a");
  });
});
