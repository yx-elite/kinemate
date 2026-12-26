import { describe, expect, it } from "vitest";
import { MotionFile, type MotionStep } from "./index.ts";
import { boxAround, boxesAround, type DrawnBox, inside, movedPoint, moverOf, placesOf } from "./places.ts";

// A small line, up along Y: the top belt carries pallets toward −X past Station 1 (x 500) to
// Station 2 (x 0), where a pop-up under the belt lifts the pallet 70 mm of its 80 mm stroke: it
// travels 10 mm before it meets the pallet. A bottom belt runs back toward +X, 400 mm lower.
const finding = { evidence: "Seen in the drawing", sure: "high" as const };
const palletBox = (x: number, y: number): DrawnBox => [[x - 160, y, -160], [x + 160, y + 20, 160]];
const set = { time: 1, by: "you" as const };
const line = (steps: MotionStep[], popupAt = 0, palletY = 900, more: object[] = []) =>
  MotionFile.parse({
    format: 1,
    belts: [
      { ...finding, id: "top", name: "Top belt", parts: ["Belt:1"], direction: [-1, 0, 0], surface: 900 },
      { ...finding, id: "bottom", name: "Bottom belt", parts: ["Belt:2"], direction: [1, 0, 0], surface: 500 },
    ],
    groups: [
      { ...finding, id: "popup", name: "Pop-up", kind: "slide", parts: ["Lift:1"], axis: [0, 1, 0], travel: 80, modelledAt: popupAt, carries: { from: 10 } },
      { ...finding, id: "pallet-a", name: "Pallet A", kind: "carried", parts: ["Pallet:1"], on: "top" },
      { ...finding, id: "pallet-b", name: "Pallet B", kind: "carried", parts: ["Pallet:2"], on: "top" },
      ...more,
    ],
    stations: [
      { name: "Station 1", at: [500, 910, 0] },
      { name: "Station 2", at: [0, 910, 0] },
      { name: "Return", at: [300, 510, 0] },
    ],
    steps,
  });
/** The pop-up's carriage tops out 10 mm under the belt's top when it is down, and stands `popupAt` higher as drawn. */
const boxes = (popupAt = 0, palletY = 900) =>
  new Map<string, DrawnBox>([
    ["popup", [[-100, 700 + popupAt, -100], [100, 890 + popupAt, 100]]],
    ["pallet-a", palletBox(0, palletY)],
    ["pallet-b", palletBox(500, 900)],
  ]);
const rounded = (point: readonly number[]) => point.map((value) => Math.round(value * 10) / 10);

describe("placesOf", () => {
  const up: MotionStep = { ...set, id: "up", do: "move", group: "popup", to: 80, profile: "even", start: { first: true } };
  const down: MotionStep = { ...set, id: "down", do: "move", group: "popup", to: 0, profile: "even", start: { after: "up" } };
  const run: MotionStep = { ...set, id: "run", do: "run", belt: "top", start: { after: "down" } };

  it("lets the pop-up travel alone until it meets the pallet, then lifts it", () => {
    const places = placesOf(line([up]), boxes());
    // An even move: 10 mm of 80 takes an eighth of its second.
    expect(places.thing("pallet-a", 0.1)).toMatchObject({ on: "top" });
    expect(rounded(movedPoint(places.thing("pallet-a", 0.1)!.move, [0, 900, 0]))).toEqual([0, 900, 0]);
    expect(places.thing("pallet-a", 0.5)).toMatchObject({ on: "popup" });
    expect(rounded(movedPoint(places.thing("pallet-a", 0.5)!.move, [0, 900, 0]))).toEqual([0, 930, 0]);
    expect(rounded(movedPoint(places.thing("pallet-a", 1)!.move, [0, 900, 0]))).toEqual([0, 970, 0]);
    expect(places.held.get("pallet-a")).toEqual([{ from: 0, on: "top" }, { from: 0.125, on: "popup", why: "popup" }]);
  });

  it("lifts only the pallet over the pop-up", () => {
    const places = placesOf(line([up]), boxes());
    expect(places.thing("pallet-b", 1)).toMatchObject({ on: "top" });
    expect(places.at(1).has("pallet-b")).toBe(false);
  });

  it("leaves the pallet on the belt on the way down, and the belt carries it on from there", () => {
    const places = placesOf(line([up, down, run]), boxes());
    // Down again: the pallet rests on the belt from 10 mm, and the pop-up goes on alone.
    expect(places.thing("pallet-a", 2)).toMatchObject({ on: "top" });
    expect(rounded(movedPoint(places.thing("pallet-a", 2)!.move, [0, 900, 0]))).toEqual([0, 900, 0]);
    expect(places.position("popup", 2)).toBe(0);
    // No station is ahead of pallet A, so it stays; pallet B rides to Station 2, not to the bottom belt's station.
    expect(rounded(movedPoint(places.thing("pallet-b", 3)!.move, [500, 900, 0]))).toEqual([0, 900, 0]);
    expect(rounded(movedPoint(places.thing("pallet-a", 3)!.move, [0, 900, 0]))).toEqual([0, 900, 0]);
  });

  it("starts with the pallet on the pop-up when the drawing shows it lifted, and lowers it onto the belt", () => {
    const lower: MotionStep = { ...down, start: { first: true } };
    const on: MotionStep = { ...set, id: "on", do: "run", belt: "top", to: "Station 1", start: { after: "down" } };
    const places = placesOf(line([lower, on], 80, 970), boxes(80, 970));
    expect(places.thing("pallet-a", 0)).toMatchObject({ on: "popup" });
    // The pop-up goes down 80 mm; the pallet stops on the belt after 70.
    expect(rounded(movedPoint(places.thing("pallet-a", 1)!.move, [0, 970, 0]))).toEqual([0, 900, 0]);
    expect(places.thing("pallet-a", 1)).toMatchObject({ on: "top" });
    // The belt then carries it from where it was left, at the belt's height: the station named is behind it, so it stays.
    expect(rounded(movedPoint(places.thing("pallet-a", 2)!.move, [0, 970, 0]))).toEqual([0, 900, 0]);
  });

  it("does not carry a lifted pallet when the belt runs under it", () => {
    const under: MotionStep = { ...set, id: "under", do: "run", belt: "top", start: { after: "up" } };
    const places = placesOf(line([up, under]), boxes());
    expect(rounded(movedPoint(places.thing("pallet-a", 2)!.move, [0, 900, 0]))).toEqual([0, 970, 0]);
    expect(rounded(movedPoint(places.thing("pallet-b", 2)!.move, [500, 900, 0]))).toEqual([0, 900, 0]);
  });

  it("takes a pallet away, fading, and brings it back at a station of another belt", () => {
    const leave: MotionStep = { ...set, id: "leave", do: "pass", thing: "pallet-a", to: "away", start: { first: true } };
    const arrive: MotionStep = { ...set, id: "arrive", do: "pass", thing: "pallet-a", to: "bottom", at: "Return", start: { after: "leave" } };
    const back: MotionStep = { ...set, id: "back", do: "run", belt: "bottom", start: { after: "arrive" } };
    const places = placesOf(line([leave, arrive, back]), boxes());
    expect(places.thing("pallet-a", 0.5)).toMatchObject({ on: "away", shown: 0.5 });
    expect(places.thing("pallet-a", 1)).toMatchObject({ on: "bottom", shown: 0 });
    expect(places.thing("pallet-a", 1.5)!.shown).toBe(0.5);
    // Its middle, drawn at (0, 910, 0), stands at the station.
    expect(rounded(movedPoint(places.thing("pallet-a", 2)!.move, [0, 910, 0]))).toEqual([300, 510, 0]);
    expect(places.thing("pallet-a", 2)!.shown).toBe(1);
    expect(places.stationOf("pallet-a", 2)).toBe("Return");
    expect(places.held.get("pallet-a")).toEqual([{ from: 0, on: "away", why: "leave" }, { from: 1, on: "bottom", why: "arrive" }]);
  });

  it("lets a thing that comes onto a running belt ride the rest of the run", () => {
    const leave: MotionStep = { ...set, id: "leave", do: "pass", thing: "pallet-a", to: "away", start: { first: true } };
    const arrive: MotionStep = { ...set, id: "arrive", do: "pass", thing: "pallet-a", to: "top", at: "Station 1", start: { after: "leave" } };
    const long: MotionStep = { ...set, id: "long", do: "run", belt: "top", time: 3, start: { with: "leave" } };
    const places = placesOf(line([leave, arrive, long]), boxes());
    // It shows up at Station 1 a second into the run, and is at Station 2 when the run ends.
    expect(rounded(movedPoint(places.thing("pallet-a", 1)!.move, [0, 910, 0]))).toEqual([500, 910, 0]);
    expect(movedPoint(places.thing("pallet-a", 2)!.move, [0, 910, 0])[0]).toBeCloseTo(250);
    expect(rounded(movedPoint(places.thing("pallet-a", 3)!.move, [0, 910, 0]))).toEqual([0, 910, 0]);
    expect(places.held.get("pallet-a")).toEqual([{ from: 0, on: "away", why: "leave" }, { from: 1, on: "top", why: "arrive" }]);
  });

  it("names two things the steps bring to the same place", () => {
    // Nothing takes pallet A away from Station 2, and the belt brings pallet B there.
    const places = placesOf(line([{ ...run, start: { first: true } }]), boxes());
    expect(places.clashes).toEqual([{ a: "pallet-a", b: "pallet-b", from: 1 }]);
    // Once pallet A leaves first, the place is free.
    const leave: MotionStep = { ...set, id: "leave", do: "pass", thing: "pallet-a", to: "away", start: { first: true } };
    expect(placesOf(line([leave, { ...run, start: { after: "leave" } }]), boxes()).clashes).toEqual([]);
  });

  it("is the same whichever time is asked first", () => {
    const places = placesOf(line([up, down, run]), boxes());
    const late = places.at(2.5);
    places.at(0.3);
    expect(places.at(2.5)).toEqual(late);
  });

  it("leaves a thing with no box where it is, but still hands it over", () => {
    const take: MotionStep = { ...set, id: "take", do: "pass", thing: "pallet-a", to: "popup", start: { first: true } };
    const places = placesOf(line([take, { ...up, start: { after: "take" } }]));
    expect(places.thing("pallet-a", 2)).toMatchObject({ on: "popup" });
    expect(rounded(movedPoint(places.thing("pallet-a", 2)!.move, [0, 900, 0]))).toEqual([0, 980, 0]);
  });
});

// The same line with a workpiece on each pallet: the pallet holds it, so it goes wherever its pallet goes.
describe("placesOf with things that hold things", () => {
  const up: MotionStep = { ...set, id: "up", do: "move", group: "popup", to: 80, profile: "even", start: { first: true } };
  const part = (id: string, x: number, on?: string) => ({ id, box: [[x - 50, 920, -50], [x + 50, 980, 50]] as DrawnBox, group: { ...finding, id, name: id, kind: "carried" as const, parts: [`Part:${id}`], on } });
  const parts = [part("part-a", 0, "pallet-a"), part("part-b", 500, "pallet-b"), part("loose", 2000)];
  const withParts = (steps: MotionStep[]) => line(steps, 0, 900, parts.map((found) => found.group));
  const allBoxes = new Map([...boxes(), ...parts.map((found) => [found.id, found.box] as const)]);
  const at = (places: ReturnType<typeof placesOf>, id: string, t: number, point: [number, number, number]) => rounded(movedPoint(places.thing(id, t)!.move, point));

  it("lifts the part with its pallet: the pop-up takes only the pallet", () => {
    const places = placesOf(withParts([up]), allBoxes);
    expect(at(places, "part-a", 1, [0, 950, 0])).toEqual([0, 1020, 0]);
    expect(places.held.get("part-a")).toEqual([{ from: 0, on: "pallet-a" }]);
    expect(places.held.get("pallet-a")).toEqual([{ from: 0, on: "top" }, { from: 0.125, on: "popup", why: "popup" }]);
  });

  it("carries the part along when the belt carries its pallet", () => {
    const run: MotionStep = { ...set, id: "run", do: "run", belt: "top", start: { first: true } };
    const places = placesOf(withParts([run]), allBoxes);
    expect(at(places, "part-b", 1, [500, 950, 0])).toEqual([0, 950, 0]);
    expect(places.held.get("part-b")).toEqual([{ from: 0, on: "pallet-b" }]);
  });

  it("hides the part while its pallet is away", () => {
    const leave: MotionStep = { ...set, id: "leave", do: "pass", thing: "pallet-a", to: "away", start: { first: true } };
    const places = placesOf(withParts([leave]), allBoxes);
    expect(places.thing("part-a", 0.5)!.shown).toBe(0.5);
    expect(places.thing("part-a", 1)).toMatchObject({ on: "pallet-a", shown: 0 });
    expect(places.at(1).get("part-a")!.shown).toBe(0);
  });

  it("never names a thing and what holds it as two things in one place, but does name a thing set down there", () => {
    const leave: MotionStep = { ...set, id: "leave", do: "pass", thing: "loose", to: "away", start: { first: true } };
    const onto: MotionStep = { ...set, id: "onto", do: "pass", thing: "loose", to: "pallet-a", at: "Station 2", start: { after: "leave" } };
    const held = placesOf(withParts([leave, onto]), allBoxes);
    // Its middle went to the station, into the pallet and into the part already on it.
    expect(at(held, "loose", 2, [2000, 950, 0])).toEqual([0, 910, 0]);
    expect(held.clashes).toEqual([{ a: "part-a", b: "loose", from: 1 }]);
    const down = placesOf(withParts([leave, { ...onto, to: "ground" }]), allBoxes);
    expect(down.clashes).toEqual([{ a: "pallet-a", b: "loose", from: 1 }, { a: "part-a", b: "loose", from: 1 }]);
  });

  it("leaves a thing on the ground where it is when a pass would make two things hold each other", () => {
    const loop: MotionStep = { ...set, id: "loop", do: "pass", thing: "pallet-b", to: "part-b", start: { first: true } };
    const run: MotionStep = { ...set, id: "run", do: "run", belt: "top", start: { after: "loop" } };
    const places = placesOf(withParts([loop, run]), allBoxes);
    expect(places.held.get("pallet-b")).toEqual([{ from: 0, on: "ground", why: "loop" }]);
    // Off the belt, the run leaves it, and its part, where they are.
    expect(at(places, "pallet-b", 2, [500, 900, 0])).toEqual([500, 900, 0]);
    expect(at(places, "part-b", 2, [500, 950, 0])).toEqual([500, 950, 0]);
  });
});

// A pusher beside the top belt, 20 mm behind pallet A, pushes it along +X.
describe("placesOf with a pusher", () => {
  const pusher = (way?: "lifts" | "pushes") => ({ ...finding, id: "pusher", name: "Pusher", kind: "slide" as const, parts: ["Pusher:1"], axis: [1, 0, 0], travel: 100, modelledAt: 0, carries: { from: 20, ...(way && { way }) } });
  const all = new Map([...boxes(), ["pusher", [[-220, 880, -100], [-180, 940, 100]] as DrawnBox]]);
  const steps: MotionStep[] = [
    { ...set, id: "out", do: "move", group: "pusher", to: 60, profile: "even", start: { first: true } },
    { ...set, id: "further", do: "move", group: "pusher", to: 100, profile: "even", start: { after: "out" } },
    { ...set, id: "back", do: "move", group: "pusher", to: 0, profile: "even", start: { after: "further" } },
    { ...set, id: "run", do: "run", belt: "top", start: { after: "back" } },
  ];
  const palletX = (places: ReturnType<typeof placesOf>, t: number) => rounded(movedPoint(places.thing("pallet-a", t)!.move, [0, 900, 0]))[0];

  it("takes the pallet where it meets it, keeps it over two moves out, and leaves it where it pushed it", () => {
    const places = placesOf(line(steps, 0, 900, [pusher("pushes")]), all);
    expect(palletX(places, 0.2)).toBe(0);
    expect(palletX(places, 1)).toBe(40);
    expect(palletX(places, 2)).toBe(80);
    // Going back, it lets go at once: the pallet stays, on the belt.
    expect(palletX(places, 2.5)).toBe(80);
    expect(places.thing("pallet-a", 2.5)).toMatchObject({ on: "top" });
    expect(places.held.get("pallet-a")).toEqual([{ from: 0, on: "top" }, { from: 0.333333, on: "pusher", why: "pusher" }, { from: 2, on: "top", why: "pusher" }]);
    // The belt carries it on from there, to the next station ahead.
    expect(palletX(places, 4)).toBe(0);
  });

  it("brings the pallet back with it when it lifts instead, as it was before", () => {
    const places = placesOf(line(steps, 0, 900, [pusher()]), all);
    expect(palletX(places, 2)).toBe(80);
    expect(palletX(places, 3)).toBe(0);
    expect(places.held.get("pallet-a")?.at(-1)).toEqual({ from: 2.8, on: "top", why: "pusher" });
  });
});

// The pop-up again, flush with the belt this time: it meets its pallet at 0, right where it rests. Past
// Station 2 the belt goes on to Station 3 (x −500).
describe("placesOf with a slide that rests right where it meets its load", () => {
  const flush = (steps: MotionStep[], popup: { from?: number; modelledAt?: number; startsAt?: number } = {}) => {
    const { from = 0, ...at } = popup;
    const motion = line(steps);
    const groups = motion.groups.map((group) => (group.id === "popup" ? { ...group, ...at, carries: { from } } : group));
    return placesOf(MotionFile.parse({ ...motion, groups, stations: [...motion.stations, { name: "Station 3", at: [-500, 910, 0] }] }), new Map([...boxes(), ["popup", [[-100, 700, -100], [100, 900, 100]] as DrawnBox]]));
  };
  const step = (id: string, to: number, start: MotionStep["start"]): MotionStep => ({ ...set, id, do: "move", group: "popup", to, profile: "even", start });
  const run = (start: MotionStep["start"], id = "run"): MotionStep => ({ ...set, id, do: "run", belt: "top", start });
  const [up, down] = [step("up", 80, { first: true }), step("down", 0, { after: "up" })];
  /** Where the middle of a pallet drawn at `x` stands at `t`: along the belt, and its height. */
  const at = (places: ReturnType<typeof placesOf>, id: string, x: number, t: number) => rounded(movedPoint(places.thing(id, t)!.move, [x, 910, 0])).slice(0, 2);

  it("lifts a pallet that rode onto it", () => {
    const places = flush([run({ first: true }), step("up", 80, { after: "run" })]);
    expect(at(places, "pallet-b", 500, 1)).toEqual([0, 910]);
    expect(at(places, "pallet-b", 500, 1.5)).toEqual([0, 950]);
    expect(at(places, "pallet-b", 500, 2)).toEqual([0, 990]);
  });

  it("sets the pallet down on the belt, which carries it on", () => {
    const places = flush([up, down, run({ after: "down" })]);
    expect(at(places, "pallet-a", 0, 1)).toEqual([0, 990]);
    expect(at(places, "pallet-a", 0, 2)).toEqual([0, 910]);
    expect(at(places, "pallet-a", 0, 3)).toEqual([-500, 910]);
    expect(places.held.get("pallet-a")!.map(({ on }) => on)).toEqual(["popup", "top"]);
  });

  it("leaves the pallet to the belt until it first goes up, and when it never does", () => {
    expect(at(flush([run({ first: true })]), "pallet-a", 0, 1)).toEqual([-500, 910]);
    expect(at(flush([run({ first: true }), step("up", 80, { after: "run" })]), "pallet-a", 0, 2)).toEqual([-500, 910]);
  });

  it("takes one pallet after the other, when it goes up twice in a cycle", () => {
    // It lifts pallet A and sets it down, the belt brings pallet B in its place, and it lifts that one: the moves listed last first.
    const places = flush([step("down-2", 0, { after: "up-2" }), step("up-2", 80, { after: "run" }), run({ after: "down" }), down, up]);
    expect(at(places, "pallet-a", 0, 4)).toEqual([-500, 910]);
    expect(at(places, "pallet-b", 500, 1)).toEqual([500, 910]);
    expect(at(places, "pallet-b", 500, 4)).toEqual([0, 990]);
    expect(at(places, "pallet-b", 500, 5)).toEqual([0, 910]);
    expect(places.held.get("pallet-b")).toEqual([{ from: 0, on: "top" }, { from: 3, on: "popup", why: "popup" }, { from: 5, on: "top", why: "popup" }]);
  });

  it("keeps the pallet as it comes down and goes right up again, in whatever order the file lists its moves", () => {
    const places = flush([step("again", 80, { after: "down" }), up, down]);
    expect([1, 2, 3].map((t) => at(places, "pallet-a", 0, t))).toEqual([[0, 990], [0, 910], [0, 990]]);
  });

  it("lifts a pallet that a pass step brings in at the very moment it goes up", () => {
    const pass = { ...set, do: "pass" as const, thing: "pallet-a" };
    const places = flush([step("up", 80, { after: "leave" }), { ...pass, id: "leave", to: "away", start: { first: true } }, { ...pass, id: "arrive", to: "top", at: "Station 2", start: { after: "leave" } }]);
    expect(at(places, "pallet-a", 0, 2)).toEqual([0, 990]);
  });

  it("sets down the pallet it holds as the cycle starts", () => {
    const places = flush([step("down", 0, { first: true }), run({ after: "down" })], { startsAt: 80 });
    expect(places.thing("pallet-a", 0)).toMatchObject({ on: "popup" });
    expect(places.thing("pallet-a", 1)).toMatchObject({ on: "top" });
  });

  it("does the same at any other meeting point it rests at", () => {
    // Drawn 10 mm up, right under the pallet: the belt carries pallet A on, and pallet B onto it, until it goes up. Then it comes back there.
    const places = flush([run({ first: true }), step("up", 80, { after: "run" }), step("down", 10, { after: "up" }), run({ after: "down" }, "on")], { from: 10, modelledAt: 10 });
    expect(at(places, "pallet-a", 0, 1)).toEqual([-500, 910]);
    expect([1, 2, 3, 4].map((t) => at(places, "pallet-b", 500, t))).toEqual([[0, 910], [0, 980], [0, 910], [-500, 910]]);
  });

  it("pushes from where it rests, one pallet after the other", () => {
    const pusher = { ...finding, id: "pusher", name: "Pusher", kind: "slide", parts: ["Pusher:1"], axis: [0, 0, 1], travel: 400, modelledAt: 0, carries: { from: 0, way: "pushes" } };
    const push = (id: string, to: number, after?: string): MotionStep => ({ ...set, id, do: "move", group: "pusher", to, profile: "even", start: after ? { after } : { first: true } });
    const places = placesOf(line([push("out", 400), push("back", 0, "out"), run({ after: "back" }), push("out-2", 400, "run")], 0, 900, [pusher]), new Map([...boxes(), ["pusher", [[-100, 900, -200], [100, 940, -160]] as DrawnBox]]));
    const across = (id: string, t: number) => rounded(movedPoint(places.thing(id, t)!.move, [0, 0, 0]))[2];
    expect([1, 2, 4].map((t) => across("pallet-a", t))).toEqual([400, 400, 400]);
    expect([1, 3, 4].map((t) => across("pallet-b", t))).toEqual([0, 0, 400]);
  });
});

// A jaw on a carriage closes 20 mm until it touches its part, and the carriage takes both 300 mm along Z.
describe("placesOf with a jaw that stops right where it meets its part", () => {
  const machine = (steps: MotionStep[], jaw: { travel?: number; modelledAt?: number } = {}) =>
    placesOf(
      MotionFile.parse({
        format: 1,
        belts: [],
        groups: [
          { ...finding, id: "carriage", name: "Carriage", kind: "slide", parts: ["X:1"], axis: [0, 0, 1], travel: 300, modelledAt: 0 },
          { ...finding, id: "jaw", name: "Jaw", kind: "slide", parts: ["Jaw:1"], axis: [1, 0, 0], travel: 20, modelledAt: 0, ...jaw, on: "carriage", carries: { from: 20 } },
          { ...finding, id: "part", name: "Part", kind: "carried", parts: ["Part:1"] },
        ],
        stations: [],
        steps,
      }),
      new Map<string, DrawnBox>([["jaw", [[0, 0, 0], [20, 40, 40]]], ["part", [[40, 0, 0], [80, 40, 40]]]]),
    );
  const move = (group: string, to: number, start: number): MotionStep => ({ ...set, id: `${group}-${to}`, do: "move", group, to, profile: "even", start: { first: true, wait: start } });
  const partAt = (places: ReturnType<typeof placesOf>, t: number) => movedPoint(places.thing("part", t)!.move, [0, 0, 0]);

  it("holds the part from there on, until it opens", () => {
    const places = machine([move("jaw", 20, 0), move("carriage", 300, 1), move("jaw", 0, 2)]);
    expect(places.held.get("part")).toEqual([{ from: 0, on: "ground" }, { from: 1, on: "jaw", why: "jaw" }, { from: 2, on: "ground", why: "jaw" }]);
    expect(partAt(places, 3)).toEqual([0, 0, 300]);
  });

  it("holds it from the start when it is drawn closed, also when it never opens or could close further", () => {
    for (const travel of [20, 30]) {
      expect(partAt(machine([move("carriage", 300, 0), move("jaw", 0, 1)], { travel, modelledAt: 20 }), 2)).toEqual([0, 0, 300]);
      expect(partAt(machine([move("carriage", 300, 0)], { travel, modelledAt: 20 }), 1)).toEqual([0, 0, 300]);
    }
  });
});

// A lift drawn up at the top belt's height, with a short belt of its own that runs toward −X. It
// goes down 400 mm to the bottom level with the pallet on its belt.
describe("placesOf with a belt mounted on a lift", () => {
  const machine = (steps: MotionStep[]) =>
    MotionFile.parse({
      format: 1,
      belts: [{ ...finding, id: "short", name: "Lift belt", parts: ["Belt:3"], direction: [-1, 0, 0], surface: 900, on: "lift" }],
      groups: [
        { ...finding, id: "lift", name: "Lift", kind: "slide", parts: ["Lift:2"], axis: [0, 1, 0], travel: 400, modelledAt: 400 },
        { ...finding, id: "pallet-c", name: "Pallet C", kind: "carried", parts: ["Pallet:3"], on: "short" },
        { ...finding, id: "pallet-d", name: "Pallet D", kind: "carried", parts: ["Pallet:4"] },
      ],
      // As drawn, on the lift's belt up at the top.
      stations: [{ name: "Lift end", at: [-700, 910, 0] }],
      steps,
    });
  const drawn = new Map<string, DrawnBox>([
    ["pallet-c", palletBox(-500, 900)],
    ["pallet-d", palletBox(3000, 900)],
  ]);
  const lower: MotionStep = { ...set, id: "lower", do: "move", group: "lift", to: 0, profile: "even", start: { first: true } };
  const run: MotionStep = { ...set, id: "run", do: "run", belt: "short", start: { after: "lower" } };
  const at = (places: ReturnType<typeof placesOf>, id: string, t: number, point: [number, number, number]) => rounded(movedPoint(places.thing(id, t)!.move, point));

  it("lowers the belt with the lift, and the pallet on it, then runs the pallet to the station drawn beside it", () => {
    const places = placesOf(machine([lower, run]), drawn);
    expect(at(places, "pallet-c", 0.5, [-500, 910, 0])).toEqual([-500, 710, 0]);
    expect(at(places, "pallet-c", 1, [-500, 910, 0])).toEqual([-500, 510, 0]);
    // The 3D view moves the belt's own parts with its lift.
    expect(rounded(movedPoint(places.at(1).get("short")!.move, [0, 0, 0]))).toEqual([0, -400, 0]);
    expect(places.at(0).has("short")).toBe(false);
    // The station is a place on the belt as drawn: down here it stands 400 mm lower.
    expect(at(places, "pallet-c", 2, [-500, 910, 0])).toEqual([-700, 510, 0]);
    expect(places.held.get("pallet-c")).toEqual([{ from: 0, on: "short" }]);
    expect(places.stationOf("pallet-c", 2)).toBe("Lift end");
  });

  it("brings a thing in at a station of the lowered belt", () => {
    const leave: MotionStep = { ...set, id: "leave", do: "pass", thing: "pallet-d", to: "away", start: { first: true } };
    const arrive: MotionStep = { ...set, id: "arrive", do: "pass", thing: "pallet-d", to: "short", at: "Lift end", start: { after: "lower" } };
    const places = placesOf(machine([lower, leave, arrive]), drawn);
    // Its middle, drawn at (3000, 910, 0), comes to the station where the lowered belt has it.
    expect(at(places, "pallet-d", 2, [3000, 910, 0])).toEqual([-700, 510, 0]);
    expect(places.thing("pallet-d", 2)).toMatchObject({ on: "short", shown: 1 });
  });
});

// A pick and place: a gripper on a lift (up along Y) on a carriage that slides along X, and a table that turns.
describe("placesOf with mounted groups and pass steps", () => {
  const machine = (steps: MotionStep[]) =>
    MotionFile.parse({
      format: 1,
      belts: [],
      groups: [
        { ...finding, id: "x", name: "Carriage", kind: "slide", parts: ["X:1"], axis: [1, 0, 0], travel: 300, modelledAt: 0 },
        { ...finding, id: "z", name: "Lift", kind: "slide", parts: ["Z:1"], axis: [0, 1, 0], travel: 100, modelledAt: 0, on: "x" },
        { ...finding, id: "table", name: "Table", kind: "turn", parts: ["Table:1"], axis: [0, 1, 0], origin: [300, 0, 0], travel: 90, modelledAt: 0 },
        { ...finding, id: "part", name: "Part", kind: "carried", parts: ["Part:1"] },
      ],
      stations: [],
      steps,
    });
  const steps: MotionStep[] = [
    { ...set, id: "grip", do: "pass", thing: "part", to: "z", start: { first: true } },
    { ...set, id: "lift", do: "move", group: "z", to: 100, profile: "even", start: { after: "grip" } },
    { ...set, id: "across", do: "move", group: "x", to: 300, profile: "even", start: { after: "lift" } },
    { ...set, id: "lower", do: "move", group: "z", to: 50, profile: "even", start: { after: "across" } },
    { ...set, id: "release", do: "pass", thing: "part", to: "table", start: { after: "lower" } },
    { ...set, id: "away", do: "move", group: "z", to: 100, profile: "even", start: { after: "release" } },
    { ...set, id: "turn", do: "move", group: "table", to: 90, profile: "even", start: { after: "away" } },
  ];
  const places = placesOf(machine(steps));
  const partAt = (t: number, point: [number, number, number] = [0, 0, 0]) => rounded(movedPoint(places.thing("part", t)!.move, point));

  it("moves a group with the group it is mounted on", () => {
    expect(rounded(movedPoint(places.at(2.5).get("z")!.move, [0, 0, 0]))).toEqual([150, 100, 0]);
  });

  it("carries the part with the gripper, leaves it where it is released, and turns it with the table", () => {
    expect(partAt(0.5)).toEqual([0, 0, 0]);
    expect(partAt(2.5)).toEqual([150, 100, 0]);
    expect(partAt(4)).toEqual([300, 50, 0]);
    // The lift goes back up alone.
    expect(partAt(6)).toEqual([300, 50, 0]);
    // The table turns a point 100 mm out from its middle a quarter round, about Y.
    expect(partAt(7, [-100, 0, 0])).toEqual([300, 50, 100]);
    expect(places.held.get("part")).toEqual([{ from: 0, on: "z", why: "grip" }, { from: 4, on: "table", why: "release" }]);
  });
});

describe("placesOf with real speeds, start places, endless turns and copies", () => {
  const withBelt = (motion: MotionFile, speed?: number) => ({ ...motion, belts: motion.belts.map((belt) => (belt.id === "top" ? { ...belt, ...(speed !== undefined && { speed }) } : belt)) });
  const run: MotionStep = { ...set, id: "run", do: "run", belt: "top", time: 4, start: { first: true } };
  const x = (places: ReturnType<typeof placesOf>, id: string, t: number, from: number) => Math.round(movedPoint(places.thing(id, t)!.move, [from, 900, 0])[0]);

  it("carries each thing at the belt's speed, and each waits at its station once it gets there", () => {
    // Pallet B is 500 mm from Station 2, so it waits there from 2.5 s on; without a speed it takes the whole run.
    const fast = placesOf(withBelt(line([run]), 200), boxes(0, 900));
    expect([1, 2.5, 4].map((t) => x(fast, "pallet-b", t, 500))).toEqual([300, 0, 0]);
    const eased = placesOf(line([run]), boxes(0, 900));
    expect(x(eased, "pallet-b", 2.5, 500)).toBeGreaterThan(0);
    expect(x(eased, "pallet-b", 4, 500)).toBe(0);
  });

  it("goes only as far as the run lasts at that speed", () => {
    const short = placesOf(withBelt(line([{ ...run, time: 1 }]), 200), boxes(0, 900));
    expect(x(short, "pallet-b", 1, 500)).toBe(300);
  });

  it("starts a slide where startsAt says, and moves it on from there", () => {
    const motion = line([{ ...set, id: "down", do: "move", group: "popup", to: 0, profile: "even", start: { first: true } }]);
    const started = { ...motion, groups: motion.groups.map((group) => (group.id === "popup" ? { ...group, startsAt: 80 } : group)) };
    const places = placesOf(started, boxes());
    expect([0, 0.5, 1].map((t) => places.position("popup", t))).toEqual([80, 40, 0]);
    // Up at the start, it holds the pallet over it, and sets it down on its way down.
    expect(places.thing("pallet-a", 0)).toMatchObject({ on: "popup" });
    expect(places.thing("pallet-a", 1)).toMatchObject({ on: "top" });
  });

  it("turns a pulley with its belt, 360 degrees for each turn of its rim, with no steps of its own", () => {
    const pulley = { ...finding, id: "pulley", name: "Pulley", kind: "turn" as const, parts: ["Pulley:1"], axis: [0, 0, 1] as const, origin: [1400, 880, 0] as const, travel: 360, modelledAt: 0, drivenBy: { belt: "top", diameter: 100 / Math.PI } };
    const motion = withBelt(line([run]), 200);
    const places = placesOf(MotionFile.parse({ ...motion, groups: [...motion.groups, pulley] }));
    // 200 mm/s for 4 s is 800 mm: 8 turns of a 100 mm rim.
    expect(Math.round(places.position("pulley", 4))).toBe(2880);
    expect(Math.round(places.position("pulley", 1))).toBe(720);
  });

  it("lets a turn that spins go on past its travel", () => {
    const table = { ...finding, id: "table", name: "Table", kind: "turn", parts: ["Table:1"], axis: [0, 1, 0], origin: [0, 0, 0], travel: 360, modelledAt: 0, spins: true };
    const places = placesOf(line([{ ...set, id: "index", do: "move", group: "table", to: 450, profile: "even", start: { first: true } }], 0, 900, [table]));
    expect(places.position("table", 1)).toBe(450);
  });

  it("draws a copy of a pallet at its station, carries it like any pallet, and finds it where another stands", () => {
    const motion = line([run]);
    const copied = (at: string) => withBelt({ ...motion, groups: motion.groups.map((group) => (group.id === "pallet-b" ? { ...group, copies: [{ id: "pallet-c", at }] } : group)) }, 200);
    const places = placesOf(copied("Return"), boxes(0, 900));
    expect(places.at(0).has("pallet-c")).toBe(true);
    expect(places.thing("pallet-c", 0)).toMatchObject({ on: "top" });
    expect(rounded(movedPoint(places.thing("pallet-c", 0)!.move, [500, 910, 0]))).toEqual([300, 510, 0]);
    expect(places.held.get("pallet-c")).toEqual([{ from: 0, on: "top" }]);
    // Put where Pallet B stands as drawn, it stands in the same place from the start.
    expect(placesOf(copied("Station 1"), boxes(0, 900)).clashes).toContainEqual({ a: "pallet-b", b: "pallet-c", from: 0 });
  });
});

describe("paths inside others", () => {
  it("takes in the part itself and every part inside it, not one whose name only starts the same", () => {
    expect(inside("Line/Frame:1", "Line/Frame:1")).toBe(true);
    expect(inside("Line/Frame:1/Feet:1/Foot:2", "Line/Frame:1")).toBe(true);
    expect(inside("Line/Motor:10", "Line/Motor:1")).toBe(false);
    expect(inside("Line", "Line/Frame:1")).toBe(false);
  });

  it("finds what moves a part: the mover it is, or is inside", () => {
    const movers = [
      { id: "lift", parts: ["Line/Lift:1"] },
      { id: "arm", parts: ["Line/Arm:1/Link", "Line/Arm:1/Gripper:1"] },
    ];
    expect(moverOf(movers, "Line/Lift:1")?.id).toBe("lift");
    expect(moverOf(movers, "Line/Arm:1/Gripper:1/Finger:2")?.id).toBe("arm");
    expect(moverOf(movers, "Line/Arm:1")).toBeUndefined();
    expect(moverOf(movers, "Line/Frame:1")).toBeUndefined();
  });
});

describe("boxes from the part list", () => {
  const at = (x: number): DrawnBox => [[x, 0, 0], [x + 1, 1, 1]];

  it("goes round the parts a mover names and those inside a sub-assembly it names", () => {
    const parts = [
      { path: "Line/Motor:1", box: at(0) },
      { path: "Line/Motor:10", box: at(50) },
      { path: "Line/Lift:1/Plate:1", box: at(10) },
      { path: "Line/Lift:1/Frame:1/Foot:2", box: at(20) },
    ];
    const boxes = boxesAround(
      [
        { id: "motor", parts: ["Line/Motor:1"] },
        { id: "lift", parts: ["Line/Lift:1"] },
        // One part may be in two movers, such as a product and its copy, and a mover may name it twice.
        { id: "plate", parts: ["Line/Lift:1/Plate:1", "Line/Lift:1/Plate:1"] },
        { id: "gone", parts: ["Line/Belt:1"] },
      ],
      parts,
    );
    expect([...boxes]).toEqual([
      ["motor", at(0)],
      ["lift", [[10, 0, 0], [21, 1, 1]]],
      ["plate", at(10)],
    ]);
    expect(boxAround(["Line"], parts)).toEqual([[0, 0, 0], [51, 1, 1]]);
    expect(boxAround(["Line/Belt:1"], parts)).toBeUndefined();
  });

  it("gives what comparing every part with every name gives, looking at each part only a few times", () => {
    const parts = Array.from({ length: 3000 }, (_, index) => ({ path: `Line/Cell:${index % 7}/Unit:${index % 91}/Part:${index}`, box: at((index * 7919) % 5000) }));
    let looks = 0;
    const counted = parts.map(({ path, box }) => ({
      get path() {
        looks++;
        return path;
      },
      box,
    }));
    const movers = Array.from({ length: 60 }, (_, index) => ({
      id: `m${index}`,
      parts: [...parts.filter((_, part) => part % 60 === index).map(({ path }) => path), `Line/Cell:${index % 7}/Unit:${index}`],
    }));
    const slow = movers.map(({ id, parts: names }) => {
      const found = parts.filter(({ path }) => names.some((name) => inside(path, name))).map(({ box }) => box);
      return [id, [0, 1].map((end) => [0, 1, 2].map((axis) => Math[end === 0 ? "min" : "max"](...found.map((box) => box[end]![axis]!))))];
    });
    expect([...boxesAround(movers, counted)]).toEqual(slow);
    expect(looks).toBeLessThanOrEqual(parts.length);
  });
});
