import { type DrawnBox, EMPTY_MOTION, type MotionFile, type Tour, type TourShot, type TreeNode } from "@kinemate/schema";
import type { CameraPose, PreviewHandle } from "@kinemate/viewer";
import { setLocale } from "@kinemate/words";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { HiddenParts } from "@/components/model/use-hidden-parts";
import { useHistory } from "@/components/model/use-history";
import { childrenIn } from "@/lib/hidden-paths";
import { openPage } from "@/testing/open-page";
import { useCameraLine } from "./use-camera-line";
import { useFilmHiding } from "./use-film-hiding";
import { useShowcase } from "./use-showcase";

vi.mock("sonner", () => ({ toast: () => {} }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/api", () => ({ api: { post: async () => {} } }));

const [guard, door, post, cabinet] = ["Cell/Guard:1", "Cell/Guard:1/Door:1", "Cell/Guard:1/Post:1", "Cell/Cabinet:1"] as const;
const nodes: TreeNode[] = [
  { path: "Cell", name: "Cell", parent: null, design: "Cell", kind: "assembly" },
  { path: guard, name: "Guard", parent: "Cell", design: "Guard", kind: "assembly" },
  { path: door, name: "Door", parent: guard, design: "Door", kind: "part" },
  { path: post, name: "Post", parent: guard, design: "Post", kind: "part" },
  { path: cabinet, name: "Cabinet", parent: "Cell", design: "Cabinet", kind: "part" },
];
const motion: MotionFile = {
  ...EMPTY_MOTION,
  groups: [{ id: "gate", name: "Gate", parts: ["Cell/Gate"], evidence: "Seen", sure: "high", kind: "slide", axis: [1, 0, 0], travel: 100, modelledAt: 0 }],
  steps: [{ id: "open", do: "move", group: "gate", to: 100, profile: "smooth", start: { first: true }, time: 10, by: "you" }],
};
const box: DrawnBox = [[0, 0, 0], [100, 100, 100]];
const boxes = new Map([["gate", box]]);
const placement = { up: "z", front: "-y" } as const;
const pose: CameraPose = { position: [0, -4, 1], target: [0, 0, 1] };
const view = { current: { playhead: () => 0, setPlayhead: () => {}, pose: () => pose, shotOf: () => pose, shotsOf: (_: unknown, sides: unknown[]) => sides.map(() => pose), clearWay: () => ({ way: 0, glass: [] }), fliesPast: () => false, measure: () => null, setGlass: () => {}, setFilmHiding: () => {}, hiddenAs: (_: unknown, run: () => unknown) => run(), steer: () => {}, pause: () => {} } as unknown as PreviewHandle };
/** What you hid for yourself: the parts `hidden`, and the `fasteners`. */
const hiding = (fasteners: readonly string[], hidden: readonly string[]) => ({ hidden: [...hidden, ...fasteners], fastenerGroup: fasteners, fasteners: fasteners.length, childrenOf: childrenIn(nodes), showOnly: () => {}, showFasteners: () => {} }) as unknown as HiddenParts;
const shot = (own: Partial<TourShot> = {}): TourShot => ({ id: "a", title: "Cell", from: [0, -1, 0], move: "hold", seconds: 10, at: 0, ...own });

/** The Motion page with one tour, in Camera view, in the window that builds unless it says otherwise. */
async function filmPage(tour: Partial<Tour>, { canEdit = true, fasteners = [] as readonly string[], hidden = [] as readonly string[] } = {}) {
  const mine = hiding(fasteners, hidden);
  const saved = [{ id: "film", ...tour }];
  let clears = 0;
  const page = await openPage(() => {
    const history = useHistory(true);
    const showcase = useShowcase({ view, motion, placement, name: "Cell", saved, lookApi: { path: "look" }, canEdit, history, ready: true, boxes, fasteners });
    const camera = useCameraLine({ view, showcase, on: true, selected: null, clears, look: "", nameOf: (path) => path, asked: null, leads: false });
    return { history, showcase, camera, film: useFilmHiding({ showcase, camera, nodes, mine, canEdit }) };
  });
  const does = (what: (now: typeof page.now) => unknown) => page.does(() => what(page.now));
  await does(({ camera }) => camera.setMode("camera"));
  return {
    does,
    /** A click beside the machine. */
    clicksBeside: () => (clears++, page.draws()),
    tour: () => page.now.showcase.tour,
    film: () => page.now.film,
    /** What the note over the film says, if it shows. */
    note: () => page.now.film.said?.words,
  };
}

beforeEach(() => {
  setLocale("en");
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => {});
});
afterEach(() => void vi.unstubAllGlobals());

it("leaves a tour made from the motion so when you show all in a shot that hides nothing", async () => {
  const page = await filmPage({});
  await page.does(({ film }) => film.setScope("shot"));
  expect(page.film().scope).toBe("shot");
  await page.does(({ film }) => film.shown.showAll!());
  expect(page.tour().shots).toBeUndefined();
  // Hiding a part in it does make the tour yours.
  await page.does(({ film }) => film.shown.toggle!([cabinet]));
  expect(page.tour().shots?.some(({ hides }) => hides?.includes(cabinet))).toBe(true);
});

it("says what you hid once: not again when you come back to the film, or redo it", async () => {
  const page = await filmPage({ shots: [shot()] });
  const hides = () => page.does(({ film }) => film.shown.toggle!([cabinet]));
  await hides();
  expect(page.note()).toBe("Hidden in the whole tour.");
  await page.does(({ camera }) => camera.setMode("free"));
  await page.does(({ camera }) => camera.setMode("camera"));
  expect([page.tour().hides, page.note()]).toEqual([[cabinet], undefined]);

  await hides();
  expect(page.note()).toBe("Shown in the whole tour.");
  await page.does(({ history }) => history.undo());
  expect([page.tour().hides, page.note()]).toEqual([[cabinet], undefined]);
  await page.does(({ history }) => history.redo());
  expect([page.tour().hides, page.note()]).toEqual([undefined, undefined]);
});

it("lists a part you hid twice over once, as when you hid it by hand and it is small too, and not again beside its hidden sub-assembly", async () => {
  const page = await filmPage({}, { hidden: [cabinet, door, guard, cabinet], fasteners: [post] });
  expect(page.film().mine).toEqual({ hides: [cabinet, guard], count: 3 });
});

it("keeps the film's hiding after your hand moved the camera, until the note about that is gone", async () => {
  const page = await filmPage({ shots: [shot()], hides: [cabinet] });
  await page.does(({ camera }) => camera.leave());
  expect(page.film().on).toBe(true);
  await page.clicksBeside();
  expect(page.film().on).toBe(false);
});

it("keeps what a shot hides in both halves of a split, in a copy of it and in a copy of the tour, which then goes its own way", async () => {
  const page = await filmPage({ hides: [guard], shots: [shot({ hides: [cabinet], shows: [door] })] });
  const lists = () => page.tour().shots?.map(({ hides, shows }) => [hides, shows]);
  const own = [[cabinet], [door]];
  await page.does(({ camera }) => camera.clock.seek(5));
  await page.does(({ camera }) => camera.split());
  expect(lists()).toEqual([own, own]);
  await page.does(({ camera }) => camera.copy(page.tour().shots![1]!.id));
  expect(lists()).toEqual([own, own, own]);

  await page.does(({ showcase }) => showcase.addCopy());
  expect([page.tour().id === "film", page.tour().hides, lists()]).toEqual([false, [guard], [own, own, own]]);
  await page.does(({ film }) => film.showAll());
  expect([page.tour().hides, lists()]).toEqual([undefined, [[undefined, undefined], [undefined, undefined], [undefined, undefined]]]);
  // One Undo brings all of it back, and the tour it was copied from never changed.
  await page.does(({ history }) => history.undo());
  expect([page.tour().hides, lists()]).toEqual([[guard], [own, own, own]]);
  await page.does(({ showcase }) => showcase.remove(page.tour().id));
  expect([page.tour().id, page.tour().hides, lists()]).toEqual(["film", [guard], [own, own, own]]);
});

it("changes nothing for someone who only watches, or of the fasteners, which hide as a group", async () => {
  const page = await filmPage({ hides: [guard], shots: [shot()] }, { canEdit: false });
  expect([page.film().shown.isHidden(door), page.film().ofTour.rows.map(({ label }) => label)]).toEqual([true, ["Guard"]]);
  expect(page.film().shown).not.toHaveProperty("toggle");
  await page.does(({ film }) => film.change([cabinet], true, "tour"));
  await page.does(({ film }) => film.showAll());
  expect(page.tour().hides).toEqual([guard]);

  const builds = await filmPage({ shots: [shot()] }, { fasteners: [post] });
  await builds.does(({ film }) => film.change([post, cabinet], true, "tour"));
  expect([builds.film().shown.isHidden(post), builds.tour().hides]).toEqual([true, [cabinet]]);
});

it("says a part shows here only while the whole tour hides it", async () => {
  const shows = shot({ shows: [door] });
  const listed = async (hides?: string[]) => (await filmPage({ shots: [shows], hides })).film().of(shows).tour.map(({ label, shown }) => [label, shown ?? false]);
  expect(await listed([guard])).toEqual([["Guard", false], ["Door", true]]);
  // Such as once a change of Kinora's was taken back.
  expect(await listed()).toEqual([]);
  expect(await listed([post])).toEqual([["Post", false]]);
});
