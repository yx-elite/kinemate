import type { FastenerList, LookFile, TreeNode } from "@kinemate/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChoice } from "@/components/look/use-choice";
import { moduleChanged } from "@/lib/module-signals";
import { without } from "@/lib/without";
import { openPage } from "@/testing/open-page";
import { useFasteners } from "./fasteners";
import { useHiddenParts } from "./use-hidden-parts";
import { useHistory } from "./use-history";

/** What the module's files hold, and whether the helper refuses a save, as after a teammate took over. */
const file: { look: Partial<LookFile>; fasteners: FastenerList | null; refuses: boolean } = { look: {}, fasteners: null, refuses: false };
vi.mock("sonner", () => ({ toast: { error: () => undefined } }));
vi.mock("@/lib/window-id", () => ({ windowId: () => "window-1" }));
vi.mock("@/lib/api", () => ({
  api: {
    get: async () => file.fasteners,
    post: async (path: string, _: unknown, body: { window: string; answers: { path: string; fastener: boolean | null }[] }) => {
      if (file.refuses) throw new Error("Engineer B builds now.");
      if (path === "fasteners") return body.answers.reduce((_, one) => answered(one.path, one.fastener), file.fasteners);
      for (const [name, value] of Object.entries(without(body, "window"))) file.look = { ...file.look, [name]: value ?? undefined };
    },
  },
}));

/** The fasteners' file with your answer, or a teammate's, for the part at `path`. */
const answered = (path: string, marked: boolean | null) => (file.fasteners = { ...file.fasteners!, parts: file.fasteners!.parts.map((part) => (part.paths.includes(path) ? { ...part, marked } : part)) });

type Group = Exclude<keyof LookFile, "format" | "fasteners">;
const view = (name: string) => ({ id: name, name, position: [1, 1, 1] as [number, number, number], target: [0, 0, 0] as [number, number, number] });
const shot = (title: string) => ({ id: title, title, from: [1, 1, 1] as [1, 1, 1], move: "hold" as const, seconds: 3 });

/** Each group of the look: as it is first, after your change, and after a teammate's change on top of it. */
const GROUPS = {
  light: [{ scene: "lab" }, { scene: "lab", brightness: 2 }, { scene: "hall", brightness: 2 }],
  quality: [{ preset: "high" }, { preset: "ultra" }, { preset: "high" }],
  background: [{ backdrop: "studio" }, { backdrop: "studio-dark" }, { backdrop: "studio-dark", colour: "#c02040" }],
  materials: [{ byPart: { a: { finish: "steel" } } }, { byPart: { a: { finish: "paint" } } }, { byPart: { a: { finish: "paint" }, b: { finish: "glass" } } }],
  views: [[view("Front")], [view("Front"), view("Door")], [view("Front"), view("Door"), view("Theirs")]],
  arrows: [{ belt: "always" }, { belt: "never" }, { belt: "never", lift: "always" }],
  tour: [{ shots: [shot("Start")] }, { shots: [shot("Start"), shot("Mine")] }, { shots: [shot("Start"), shot("Mine"), shot("Theirs")] }],
} as unknown as Record<Group, [object, object, object]>;

/** Everything of the look as it is first, as the page is sent with it. */
const first = (): Partial<LookFile> => Object.fromEntries(Object.entries(GROUPS).map(([name, [before]]) => [name, before]));

/** The 3D stage, open in one window: its steps, and each group of the look, as the page was sent with it. */
async function stage({ canEdit = true } = {}) {
  const sent = { canEdit, look: file.look };
  const page = await openPage(() => {
    const history = useHistory(sent.canEdit);
    const choices = Object.fromEntries((Object.keys(GROUPS) as Group[]).map((name) => [name, useChoice<object>({ path: "look" }, name, sent.look[name] as object, sent.canEdit, history)]));
    return { history, choices: choices as Record<Group, ReturnType<typeof useChoice<object>>> };
  });
  const lands = () => page.does(() => vi.advanceTimersByTimeAsync(1000));
  return {
    history: () => page.now.history,
    shows: (name: Group) => page.now.choices[name].chosen,
    async change(name: Group, next: object) {
      await page.does(() => page.now.choices[name].change(next));
      await lands();
    },
    async undo() {
      await page.does(() => page.now.history.undo());
      await lands();
    },
    async redo() {
      await page.does(() => page.now.history.redo());
      await lands();
    },
    reset: (name: Group) => page.does(() => page.now.choices[name].reset()),
    /** Building starts or stops here. */
    async builds(on: boolean) {
      sent.canEdit = on;
      await page.draws();
    },
    /** The page hears what is saved now. The helper reads the file, which has its own order of fields. */
    async hears() {
      sent.look = Object.fromEntries(Object.entries(file.look).map(([name, value]) => [name, Array.isArray(value) || !value ? value : Object.fromEntries(Object.entries(value).reverse())]));
      await page.draws();
    },
  };
}

/** A teammate builds while this window doesn't, and saves `next`. */
async function teammateSaves(here: Awaited<ReturnType<typeof stage>>, name: Group, next: object) {
  await here.builds(false);
  file.look = { ...file.look, [name]: next };
  await here.hears();
  await here.builds(true);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  Object.assign(file, { look: first(), fasteners: null, refuses: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Undo and Redo after someone else built", () => {
  it.each(Object.entries(GROUPS))("keep what a teammate saved in the %s", async (group, [before, mine, theirs]) => {
    const name = group as Group;
    const here = await stage();
    await here.change(name, mine);
    await teammateSaves(here, name, theirs);
    expect(here.shows(name)).toEqual(theirs);

    // Nothing of yours is left to undo there, and the button is off.
    await here.undo();
    expect(file.look[name]).toEqual(theirs);
    expect(here.history().canUndo).toBe(false);

    // A change you make now undoes to the teammate's work, not past it.
    await here.change(name, before);
    await here.undo();
    expect(file.look[name]).toEqual(theirs);
    expect(here.history().canUndo).toBe(false);
  });

  it("keep it for Redo too", async () => {
    const [, mine, theirs] = GROUPS.views;
    const here = await stage();
    await here.change("views", mine);
    await here.undo();
    await teammateSaves(here, "views", theirs);
    await here.redo();
    expect(file.look.views).toEqual(theirs);
    expect(here.history().canRedo).toBe(false);
  });

  it("still take back what you changed elsewhere", async () => {
    const here = await stage();
    await here.change("background", GROUPS.background[1]);
    await here.change("views", GROUPS.views[1]);
    await teammateSaves(here, "views", GROUPS.views[2]);
    await here.undo();
    expect(file.look).toMatchObject({ background: GROUPS.background[0], views: GROUPS.views[2] });
    await here.redo();
    expect(file.look).toMatchObject({ background: GROUPS.background[1], views: GROUPS.views[2] });
  });

  it("keep it when their work reaches the page only after you build again", async () => {
    const [, mine, theirs] = GROUPS.views;
    const here = await stage();
    await here.change("views", mine);
    await here.builds(false);
    file.look = { ...file.look, views: theirs as LookFile["views"] };
    await here.builds(true);
    await here.hears();
    await here.undo();
    expect(file.look.views).toEqual(theirs);
    expect(here.history().canUndo).toBe(false);
  });

  it("keep it after a save of yours was refused, as they had taken over", async () => {
    const [, mine, theirs] = GROUPS.views;
    const here = await stage();
    file.refuses = true;
    await here.change("views", mine);
    file.refuses = false;
    await teammateSaves(here, "views", theirs);
    await here.undo();
    expect(file.look.views).toEqual(theirs);
    expect(here.history().canUndo).toBe(false);
  });

  it("keep it when you tried a look of your own meanwhile", async () => {
    const [saved, mine, theirs] = GROUPS.light;
    const here = await stage({ canEdit: false });
    await here.change("light", mine);
    file.look = { ...file.look, light: theirs };
    await here.hears();
    await here.change("light", { ...mine, brightness: 1 });

    // While you only try, you step through what you tried.
    await here.undo();
    expect(here.shows("light")).toEqual(mine);
    await here.undo();
    expect(here.shows("light")).toEqual(saved);
    await here.redo();

    // Once you build, a step would save it.
    await here.builds(true);
    await here.undo();
    expect(file.look.light).toEqual(theirs);
    await here.redo();
    expect(file.look.light).toEqual(theirs);
    expect(here.history()).toMatchObject({ canUndo: false, canRedo: false });
  });
});

describe("Undo and Redo when only you build", () => {
  it.each(Object.entries(GROUPS))("go on after you stopped and started again, in the %s", async (group, [before, mine]) => {
    const name = group as Group;
    const here = await stage();
    await here.change(name, mine);
    await here.builds(false);
    await here.hears();
    await here.builds(true);
    await here.undo();
    expect(file.look[name]).toEqual(before);
    await here.redo();
    expect(file.look[name]).toEqual(mine);
  });

  it("take back your last saved change, never one that was refused", async () => {
    const [first, saved, refused] = GROUPS.views;
    const here = await stage();
    await here.change("views", saved);
    file.refuses = true;
    await here.change("views", refused);
    file.refuses = false;
    expect(here.shows("views")).toEqual(saved);
    await here.undo();
    expect(file.look.views).toEqual(first);
  });

  it.each(["when you start building", "with Reset"])("never save a look you only tried, once it went back %s", async (how) => {
    const [saved, once, twice] = GROUPS.light;
    const here = await stage({ canEdit: false });
    await here.change("light", once);
    await here.change("light", twice);
    if (how === "with Reset") await here.reset("light");
    await here.builds(true);
    expect(here.shows("light")).toEqual(saved);
    expect(here.history().canUndo).toBe(false);
    await here.undo();
    expect([here.shows("light"), file.look.light]).toEqual([saved, saved]);
  });
});

describe("Undo of a fastener answer", () => {
  it("keeps the answer a teammate gave after yours", async () => {
    file.fasteners = { format: 1, parts: [{ name: "Pin", paths: ["Line/Pin"], found: "maybe", marked: null }] } as FastenerList;
    const page = await openPage(() => {
      const history = useHistory(true);
      return { history, fasteners: useFasteners("fasteners", "made", history) };
    });
    await page.does(() => page.now.fasteners.mark(["Line/Pin"], true));
    // Your own answer, read again, is no news.
    await page.does(moduleChanged);
    expect(page.now.history.canUndo).toBe(true);

    answered("Line/Pin", false);
    await page.does(moduleChanged);
    expect(page.now.fasteners.factsOf("Line/Pin")?.marked).toBe(false);
    await page.does(() => page.now.history.undo());
    expect(file.fasteners?.parts[0]?.marked).toBe(false);
    expect(page.now.history.canUndo).toBe(false);
  });

  it("takes back one answer for several parts in one step, each to what it was", async () => {
    const part = (name: string, marked: boolean | null) => ({ name, paths: [`Line/${name}`], found: "maybe", marked });
    file.fasteners = { format: 1, parts: [part("Pin", null), part("Clip", false)] } as FastenerList;
    const page = await openPage(() => {
      const history = useHistory(true);
      return { history, fasteners: useFasteners("fasteners", "made", history) };
    });
    const marks = () => file.fasteners?.parts.map((one) => one.marked);
    await page.does(() => page.now.fasteners.mark(["Line/Pin", "Line/Clip"], true));
    expect(marks()).toEqual([true, true]);
    await page.does(() => page.now.history.undo());
    expect(marks()).toEqual([null, false]);
    expect(page.now.history.canUndo).toBe(false);
  });
});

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
    await page.does(() => page.now.hiding.showOnly(["Line/Lid"]));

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
