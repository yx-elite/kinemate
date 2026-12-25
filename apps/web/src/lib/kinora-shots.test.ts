import { blocksOf, FIRST_TOUR, onLine, type TourShot } from "@kinemate/schema";
import { describe, expect, it } from "vitest";
import { changedShots, kinoraShots, madeTour, type ShotEdits, shotsBefore, undoShots, withShots } from "./kinora-shots";
import { shot, timing } from "./test-shots";

/** The whole machine to 6 s, the lift from 7.5 to 11.5 s, and the pusher from 13.5 to 17.5 s. */
const line = onLine([shot("whole", 6), shot("lift", 4, { step: "up", words: "It goes up." }), shot("pusher", 4, { step: "push", transition: "cut" })], timing);
const spots = (shots: readonly TourShot[]) => blocksOf(shots, timing).map(({ shot: { id }, from, to }) => [id, from, to]);
const make = (...edits: ShotEdits) => kinoraShots(line, edits, timing);
const pose = (x: number) => ({ position: [x, 0, 1000], target: [0, 0, 0] }) as const;
const camera = { start: pose(4000), end: pose(3000) } as unknown as TourShot["camera"];

describe("a change of Kinora's to the tour", () => {
  it("sets only the fields it names, and leaves every other shot where it is", () => {
    const { shots, changed } = make({ id: "lift", shot: { camera, words: null } });
    expect(shots[1]).toEqual({ ...line[1], camera, words: undefined });
    expect([0, 2].map((at) => shots[at] === line[at])).toEqual([true, true]);
    expect(changed).toEqual([{ id: "lift", before: line[1], after: shots[1] }]);
  });

  it("moves a shot to a second of the cycle, in its own loop or another", () => {
    expect(spots(make({ id: "lift", shot: { start: 8.5 } }).shots)[1]).toEqual(["lift", 8.5, 12.5]);
    expect(spots(make({ id: "whole", shot: { start: 2, cycle: 2 } }).shots)).toEqual([["lift", 7.5, 11.5], ["pusher", 13.5, 17.5], ["whole", 22, 28]]);
    expect(spots(make({ id: "pusher", shot: { seconds: 6 } }).shots)[2]).toEqual(["pusher", 13.5, 19.5]);
  });

  it("adds a shot at a second, or just before its step, and a new one holds still after a cut", () => {
    const { shots, changed } = make({ id: "k1", shot: { title: "Out", seconds: 3, start: 17.5, camera } });
    expect(spots(shots)[3]).toEqual(["k1", 17.5, 20.5]);
    expect(changed).toMatchObject([{ id: "k1", before: null, after: { title: "Out", move: "hold", transition: "cut", from: [1, 0, 0] } }]);
    const early = kinoraShots(line.slice(0, 1), [{ id: "k2", shot: { title: "Push", seconds: 3, step: "push" } }], timing);
    expect(spots(early.shots)[1]).toEqual(["k2", 13.5, 16.5]);
  });

  it("counts the loop as the camera line does, also just before the cycle starts again", () => {
    // It stands half a second before the end of the first loop, as a shot of a step at the start of the second does.
    const late = onLine([shot("lift", 4, { step: "up" }), shot("next", 3, { at: 19.5, transition: "cut" })], timing);
    const spot = (edit: ShotEdits[number]["shot"]) => spots(kinoraShots(late, [{ id: "next", shot: edit }], timing).shots)[1];
    expect(spot({ start: 19 })).toEqual(["next", 19, 22]);
    expect(spot({ cycle: 1, seconds: 4 })).toEqual(["next", 19.5, 23.5]);
    expect(spot({ cycle: 2, start: 1 })).toEqual(["next", 21, 24]);
  });

  it("gives the same shots whatever order the changes come in", () => {
    const [longer, later] = [{ id: "whole", shot: { seconds: 9 } }, { id: "lift", shot: { start: 12, seconds: 1 } }] as const;
    const at = [["whole", 0, 9], ["lift", 12, 13], ["pusher", 13.5, 17.5]];
    expect(spots(make(longer, later).shots)).toEqual(at);
    expect(spots(make(later, longer).shots)).toEqual(at);
  });

  it("takes a shot away", () => {
    const { shots, changed } = make({ id: "lift", shot: null });
    expect(shots.map(({ id }) => id)).toEqual(["whole", "pusher"]);
    expect(changed).toEqual([{ id: "lift", before: line[1], after: null }]);
  });

  it("takes a camera that follows a thing along to where that stands as another step starts, unless it comes with a camera", () => {
    // The lift stands 1 m up as the pusher starts, and down at 0 s.
    const follow = (id: string, seconds: number) => (id === "lift" ? [0, 0, seconds === 14 ? 1 : 0] : null);
    const follows = (z: number) => ({ start: { position: [4000, 0, z], target: [0, 0, z] }, end: { position: [3000, 0, z], target: [0, 0, z] }, follow: "lift" }) as TourShot["camera"];
    const shown = onLine([shot("lift", 4, { step: "up", camera: follows(0) })], timing);
    const cameraAfter = (edit: ShotEdits[number]["shot"], from = shown) => kinoraShots(from, [{ id: "lift", shot: edit }], timing, follow).shots[0]!.camera;
    expect(cameraAfter({ step: "push" })).toEqual(follows(1000));
    expect(cameraAfter({ step: null }, onLine([shot("lift", 4, { step: "push", camera: follows(1000) })], timing))).toEqual(follows(0));
    expect(cameraAfter({ step: "push", camera: follows(500) })).toEqual(follows(500));
    expect(cameraAfter({ step: "push", camera: null })).toBeUndefined();
    expect(cameraAfter({ start: 14 })).toEqual(follows(0));
  });

  it("changes nothing when the shot is like that already", () => {
    expect(make({ id: "lift", shot: { words: "It goes up.", start: 7.5 } }).changed).toEqual([]);
  });

  it.each<[string, ShotEdits[number], string]>([
    ["a shot that isn't there", { id: "gone", shot: null }, "no shot"],
    ["a step that isn't there", { id: "lift", shot: { step: "gone" } }, 'no step "gone"'],
    ["a start after the cycle's end", { id: "lift", shot: { start: 20 } }, "20 s long"],
    ["a new shot with no place", { id: "k1", shot: { title: "Out", seconds: 3 } }, '"start" or a "step"'],
    ["one that covers another", { id: "whole", shot: { start: 7, seconds: 6 } }, "would not show any more"],
  ])("refuses %s, in words Kinora can act on", (_, edit, why) => {
    expect(() => make(edit)).toThrow(why);
  });

  it("may take every shot away, and needs a cycle", () => {
    expect(make(...line.map(({ id }) => ({ id, shot: null }))).shots).toEqual([]);
    expect(() => kinoraShots(line, [{ id: "lift", shot: null }], { ...timing, cycle: 0 })).toThrow("no cycle yet");
  });
});

describe("a change made on the page's own line", () => {
  it("puts in, changes and takes away only its own shots", () => {
    const own = line.map((one) => (one.id === "whole" ? { ...one, title: "Mine" } : one));
    const { shots, changed } = make({ id: "lift", shot: null }, { id: "pusher", shot: { seconds: 5 } }, { id: "k1", shot: { title: "Out", seconds: 1, start: 19 } });
    expect(withShots(own, changed).map(({ id, title, seconds }) => [id, title, seconds])).toEqual([["whole", "Mine", 6], ["pusher", "pusher", 5], ["k1", "Out", 1]]);
    expect(withShots(line, changed)).toEqual(shots);
  });
});

describe("Undo of Kinora's changes", () => {
  const first = make({ id: "lift", shot: { seconds: 3 } });
  const second = kinoraShots(first.shots, [{ id: "lift", shot: { seconds: 2 } }, { id: "whole", shot: null }], timing);

  it("puts every shot back as it was before the first of them", () => {
    const { back, clashes } = undoShots(second.shots, [...first.changed, ...second.changed], timing);
    expect(clashes).toEqual([]);
    expect(changedShots(line, onLine(withShots(second.shots, back), timing))).toEqual([]);
  });

  it("names a shot that changed since, by hand or by a later change, and gives nothing back for it", () => {
    const mine = second.shots.map((one) => (one.id === "lift" ? { ...one, title: "My lift" } : one));
    expect(undoShots(mine, second.changed, timing).clashes).toEqual(["My lift"]);
    expect(undoShots(second.shots, first.changed, timing).clashes).toEqual(["lift"]);
    // The engineer changed it between the two changes.
    const between = [{ ...second.changed.find(({ id }) => id === "lift")!, before: { ...first.shots[1]!, title: "Mine" } }];
    expect(undoShots(second.shots, [...first.changed, ...between], timing).clashes).toEqual(["lift"]);
  });

  it("still knows a shot once the cycle got shorter and the tour was saved again since", () => {
    const short = { ...timing, cycle: 15, times: new Map([["up", { start: 8, end: 9 }]]) };
    const { shots, changed } = make({ id: "k1", shot: { title: "Out", seconds: 2, start: 18 } }, { id: "pusher", shot: { words: "It pushes." } });
    // The saved shots say what they said, whatever the cycle does.
    expect(shotsBefore(shots, changed, undefined, short).clashes).toEqual([]);
    // Another shot changed by hand: the save put this one into the second loop.
    const again = onLine(shots.filter(({ id }) => id !== "pusher"), short);
    expect(again.find(({ id }) => id === "k1")).toMatchObject({ at: 3, cycle: 2 });
    expect(undoShots(again, changed.filter(({ id }) => id === "k1"), short)).toMatchObject({ clashes: [], back: [{ id: "k1", after: null }] });
  });

  describe("for a shot whose camera went along with the thing it follows since, as the motion changed", () => {
    const follows = (x: number, end = x): Partial<TourShot> => ({ camera: { start: pose(x), end: pose(end), follow: "lift" } as unknown as TourShot["camera"] });
    const at = (x: number, more: Partial<TourShot> = {}) => shot("lift", 4, { step: "up", at: 7.5, ...follows(x), ...more });
    const [renamed, spoken] = [{ title: "Up" }, { title: "Up", words: "Up it goes." }];
    const pose = (x: number) => ({ position: [x, -4000, 1000], target: [x, 0, 1000] });

    it("takes the change back and leaves the camera with its thing", () => {
      expect(undoShots([at(300, renamed)], [{ id: "lift", before: at(0), after: at(0, renamed) }], timing)).toEqual({ clashes: [], back: [{ id: "lift", before: at(300, renamed), after: at(300) }] });
      // It went along between two changes, and once more after them.
      const made = [{ id: "lift", before: at(0), after: at(0, renamed) }, { id: "lift", before: at(300, renamed), after: at(300, spoken) }];
      expect(undoShots([at(500, spoken)], made, timing)).toEqual({ clashes: [], back: [{ id: "lift", before: at(500, spoken), after: at(500) }] });
    });

    it("puts another camera back as it was", () => {
      const before = shot("lift", 4, { step: "push", at: 7.5, camera });
      expect(undoShots([at(300)], [{ id: "lift", before, after: at(0) }], timing)).toEqual({ clashes: [], back: [{ id: "lift", before: at(300), after: before }] });
    });

    it("still names it when its camera changed in any other way", () => {
      const made = [{ id: "lift", before: at(0), after: at(0, renamed) }];
      for (const now of [at(0, { ...renamed, ...follows(0, 300) }), at(300, { title: "Mine" }), shot("lift", 4, { step: "up", at: 7.5, ...renamed, camera })]) expect(undoShots([now], made, timing).clashes).toEqual([now.title]);
    });
  });

  it("finds the automatic tour again whatever order you undo the changes in", () => {
    const events = [first, second].map(({ changed }, at) => ({ type: "change-end", id: `c${at}`, result: "applied", shots: changed, ...(at === 0 && { made: line }) }) as const);
    const other = kinoraShots(first.shots, [{ id: "whole", shot: { seconds: 4 } }], timing);
    const { shots } = shotsBefore(other.shots, first.changed, madeTour(events, FIRST_TOUR), timing);
    expect(shots).toHaveLength(3);
    expect(shotsBefore(shots, other.changed, madeTour(events, FIRST_TOUR), timing)).toEqual({ clashes: [] });
  });

  it("makes the tour the automatic one again once nothing else is different", () => {
    expect(shotsBefore(first.shots, first.changed, line, timing)).toEqual({ clashes: [] });
    // Another shot changed by hand stays, so the tour is still the builder's own.
    const mine = first.shots.map((one) => (one.id === "whole" ? { ...one, title: "Mine" } : one));
    expect(shotsBefore(mine, first.changed, line, timing).shots?.map(({ title, seconds }) => [title, seconds])).toEqual([["Mine", 6], ["lift", 4], ["pusher", 4]]);
    // The first change was made on a tour of the builder's own.
    expect(shotsBefore(first.shots, first.changed, undefined, timing).shots).toHaveLength(3);
    // The builder went back to the automatic tour meanwhile: there is nothing to put back.
    expect(shotsBefore(undefined, second.changed.filter(({ after }) => !after), line, timing).shots).toBeUndefined();
  });
});
