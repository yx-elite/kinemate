import { filmHides, hiddenBy, type Timing, type TourShot } from "@kinemate/schema";
import { expect, it } from "vitest";
import { tourChange } from "@/server/kinora-changes";
import { editTour, type TourNow } from "@/server/tour-line";
import { type FilmLists, hidesAfter, shotHiding, tourHiding } from "./film-hiding";

const [guard, door, post, cabinet] = ["/m/Guard:1", "/m/Guard:1/Door:1", "/m/Guard:1/Post:1", "/m/Cabinet:1"];

const insideOf = (path: string) => (path === guard ? [door, post] : []);
const only: TourShot = { id: "a", title: "A", from: [1, 0, 0], move: "hold", seconds: 5 };
/** Which of the parts are out of the picture of the first shot of `tour`. */
const outOf = ({ hides, shots }: FilmLists) => [door, post, cabinet].filter(hiddenBy(filmHides({ hides }, shots?.[0])));
/** Hides `path`, or shows it with `hides` false, in the first shot alone. */
const inShot = (tour: FilmLists, path: string, hides: boolean): FilmLists => ({ ...tour, shots: tour.shots?.map((shot) => ({ ...shot, ...shotHiding(shot, tour.hides ?? [], [path], hides) })) });

it("keeps in a shot only what differs from the whole tour, whichever way you got there", () => {
  const guarded: FilmLists = { hides: [guard], shots: [only] };
  const shown = inShot(guarded, door, false);
  expect([outOf(shown), shown.shots]).toEqual([[post], [{ ...only, hides: undefined, shows: [door] }]]);
  // Hidden again it is as the whole tour has it, and so is a part the shot hides that the tour hides anyway.
  expect(inShot(shown, door, true).shots).toEqual(guarded.shots);
  expect(inShot(guarded, post, true).shots).toEqual(guarded.shots);
  // The whole guard shown takes the door along, and the cabinet hides only here.
  const more = inShot(inShot(shown, guard, false), cabinet, true);
  expect([outOf(more), more.shots]).toEqual([[cabinet], [{ ...only, hides: [cabinet], shows: [guard] }]]);
});

it("hides a part in every shot, also in one that showed it, and shows it in every shot, also in one that hid it", () => {
  const tour: FilmLists = { hides: [guard], shots: [{ ...only, hides: [cabinet], shows: [door] }] };
  expect(outOf(tourHiding(tour, [door], true, insideOf))).toEqual([door, post, cabinet]);
  const shown = tourHiding(tour, [cabinet, post], false, insideOf);
  expect([outOf(shown), shown.hides]).toEqual([[], [door]]);
});

it("takes a change of Kinora's back, and leaves what you hid or showed since", () => {
  const changes = [{ before: null, after: [guard, cabinet] }];
  expect(hidesAfter([guard, cabinet], changes, true)).toBeUndefined();
  // You hid the post by yourself before, and showed the cabinet since.
  expect(hidesAfter([guard], [{ before: [post], after: [guard, cabinet] }], true)).toEqual([post]);
  // You showed the door of the guard since, so the list holds what is left of the guard: that comes back too, but for the post you hid before.
  expect(hidesAfter([post, cabinet], [{ before: null, after: [guard] }], true)).toEqual([cabinet]);
  expect(hidesAfter([`${guard}/Panel:1`], [{ before: [post], after: [guard] }], true)).toEqual([post]);
  // Taking a change back that showed two parts hides them again, under what you hid since too.
  expect(hidesAfter([cabinet], [{ before: [door, post], after: null }], true)).toEqual([cabinet, door, post]);
  expect(hidesAfter([guard], [{ before: [door, post], after: null }], true)).toEqual([guard]);
  // Showing one part more brings back none that an earlier change hid and you showed.
  expect(hidesAfter([guard], [{ before: [guard, cabinet], after: [guard, cabinet, post] }])).toEqual([guard]);
});

it("shows one part of a hidden sub-assembly for Kinora, but not while the part list can't be read", () => {
  const tour = { id: "main", shots: [], made: true, hides: [guard], timing: {} as Timing };
  const edit = { hiding: { show: [door] } };
  expect(editTour(tour, edit, [door, post, cabinet])).toEqual({ lists: { hides: [post], shots: undefined }, changed: [], hides: { before: [guard], after: [post], shown: [door] } });
  expect(() => editTour(tour, edit, undefined)).toThrow("The part list can't be read now");
  // Shots that say nothing of it stay out of what is saved: they stand on the cycle of a draft that may wait.
  const own: TourShot[] = [{ id: "a", title: "A", from: [1, 0, 0], move: "hold", seconds: 5, at: 3 }];
  expect(editTour({ ...tour, made: false, shots: own }, { hiding: { hide: [cabinet] } }, []).lists).toEqual({ hides: [guard, cabinet] });
  const shows = own.map((shot) => ({ ...shot, shows: [door] }));
  expect(editTour({ ...tour, made: false, shots: shows }, { hiding: { hide: [door] } }, []).lists).toEqual({ hides: [guard], shots: own });
  // The whole of it needs no list.
  expect(editTour(tour, { hiding: { show: [guard] } }, undefined).lists.hides).toBeUndefined();
});

it("tells Kinora what is true when its change changes nothing, also of a fastener, which no tour hides by itself", async () => {
  const tour = async (): Promise<TourNow> => ({ id: "main", shots: [], made: true, hides: [guard], timing: { times: new Map(), cycle: 10, chain: [] } });
  const told = async (hiding: { hide?: string[]; show?: string[] }) => (await tourChange(null as never, { hiding }, tour, undefined, [door, post, cabinet])).nothing;
  expect(await told({ hide: [guard] })).toBe("the tour hides just those already.");
  expect(await told({ show: [cabinet] })).toContain("the tour hides none of these. Fasteners hide all together");
  expect(await told({ show: [guard] })).toBeUndefined();
});
