import { type MakePlan, type MakePlanChange, PlanGroup, type PlanPart, type PlanPort, type PlanScrews } from "@kinemate/schema";
import { changePlan } from "./plan-change.ts";
import { readAs } from "./read-plan.ts";
import { attemptsInto, type Problem } from "./resolve.ts";
import { stockPart } from "./stock.ts";
import { GUIDED_BORES } from "./stock-guided.ts";

// Ready groups: units of a machine that are built the same way each time. Kinora chooses one and sets its numbers, and a program writes its
// parts into the plan as she would: with sizes an engineer can change, and nothing hidden. Every check then looks at them as at any part.

type Number = { label: string; usual: number; min: number; max: number; unit?: string; /** What the number means, for Kinora. */ says: string; /** Only these: a size of a bought part. */ from?: readonly number[] };
/** The names and facts a group is written with. */
type Names = {
  /** The id of one of its parts, sizes or joints. */
  name(of: string): string;
  moves: string;
  /** A number that is only one of a few. */
  choice(of: string): number;
  /** How it stands: for the one part all the others sit on. */
  place: Omit<PlanPart["places"][number], "port">;
  /** What its foot is screwed to. Null on the ground. */
  host: string | null;
};
/** The first of its parts is the foot all the others stand on. */
type Written = Pick<MakePlan, "derived" | "parts" | "sums"> & { sizes?: MakePlan["sizes"]; joint: Omit<MakePlan["joints"][number], "part" | "id">; screws: PlanScrews[] };
type Group = { about: string; ports: string; with: Record<string, Number>; write(names: Names): Written };

const ALU = { kind: "made", material: "EN AW-6082 T6", colour: "aluminium" } as const;
const STEEL = { kind: "made", material: "S235JR", colour: "frame" } as const;
const thickness = (name: string, label: string, value: number): MakePlan["sizes"][number] => ({ name, label, value, min: 12, max: 2 * value, unit: "mm", why: "The usual value of this group." });
const port = (name: string, at: PlanPort["at"], out: PlanPort["out"], more: Partial<PlanPort> = {}): PlanPort => ({ name, at, out, ...more });
/** The corners a person walks or reaches past, rounded. Every other edge the program breaks by itself. */
const finished = (axis: "x" | "y" | "z", r?: number): PlanPart["features"] => (r && r > 5 ? [{ kind: "corners", axis, r }] : []);
const bought = (id: string, name: string, does: string, item: string, chosen: Record<string, number | string>, places: PlanPart["places"], colour: PlanPart["colour"] = "steel"): PlanPart => ({ id, name, kind: "bought", does, colour, stock: { item, with: chosen }, places });
const num = (sizes: Record<string, unknown>, name: string) => Number(sizes[name]);

/** What a group needs to know of a cylinder before it can leave room for it. */
function cylinderFacts(bore: number) {
  const body = stockPart("cylinder_body", { bore, stroke: 100 }).sizes;
  const rod = stockPart("cylinder_rod", { bore, stroke: 100, nut: "yes" }).sizes;
  const [thread, nut] = [String(rod.kk), num(rod, "nut")];
  return { e: num(body, "e"), long: num(body, "length") - 100, rear: num(body, "rearHigh"), collar: num(body, "spigot"), tip: num(rod, "wh") + nut, thread, threadLong: num(rod, "am") - nut, threadD: num(rod, "d") };
}
function bushingFacts(d: number) {
  const { outer, flange, thick, length } = stockPart("flange_bushing", { d }).sizes;
  return { outer: Number(outer), flange: Number(flange), thick: Number(thick), long: Number(length) };
}
/** The thread in the ends of a guide shaft, and the screws of its bushing. */
const ENDS: Record<number, "M6" | "M8" | "M10" | "M12"> = { 12: "M6", 16: "M8", 20: "M10", 25: "M12" };
const bushingScrew = (d: number): PlanScrews["thread"] => (stockThread(num(stockPart("flange_bushing", { d }).sizes, "hole")));
const stockThread = (hole: number): PlanScrews["thread"] => (hole < 4 ? "M3" : hole < 5 ? "M4" : hole < 6 ? "M5" : "M6");

/** The thread a bought part has for what is screwed to it. */
const threadIn = (item: string, chosen: Record<string, number>, of: string) => stockPart(item, chosen).ports.find(({ name }) => name === of)!.hole!.thread as PlanScrews["thread"];

const BORE: Number = { label: "Cylinder bore", usual: 32, min: 32, max: 63, from: [32, 40, 50, 63], says: "cylinder bore" };

const GROUPS: Record<PlanGroup["group"], Group> = {
  guided_lift: {
    about: "A table that goes straight up and down. A cylinder hangs in the middle under a plate, beside two guide shafts that each run in two bushings in a frame of plates. The rod pushes the table through a coupling that floats, so the guides take every side load. Its foot is a plate",
    ports: "table: top, under. frame: floor, top",
    with: {
      stroke: { label: "Lift", usual: 300, min: 20, max: 600, says: "how far it lifts" },
      high: { label: "Table height, low", usual: 0, min: 0, max: 1500, says: "top of the table at rest. Left out, or too low: as low as it can be built, about stroke + 205 with bore 32" },
      table_w: { label: "Table width", usual: 400, min: 120, max: 1500, says: "along x" },
      table_d: { label: "Table depth", usual: 300, min: 120, max: 1200, says: "along y" },
      rod_gap: { label: "Distance of the guide shafts", usual: 0, min: 0, max: 1200, says: "along x. Left out: as near as the cylinder allows, about 115" },
      off: { label: "Load off the middle", usual: 50, min: 0, max: 600, says: "how far the load may be off the middle. The guide length follows from it" },
      bore: BORE,
      shaft: { label: "Guide shaft", usual: 16, min: 12, max: 25, from: [12, 16, 20, 25], says: "guide shaft diameter" },
    },
    write({ name: n, moves, choice, place, host }) {
      const [bore, shaft] = [choice("bore"), choice("shaft")];
      const [cyl, bush] = [cylinderFacts(bore), bushingFacts(shaft)];
      const hub = Math.ceil((cyl.threadD * 1.6 + 12) / 2) * 2;
      const flats = Math.floor(hub * 0.86);
      const [plate, side, base, table] = [n("plate_t"), n("side_t"), n("base_t"), n("table_t")];
      const coupling = Math.ceil(Math.max(30, cyl.threadLong + 13));
      const spots: PlanPort["spots"] = [[`-${n("gap")} / 2`, 0], [`${n("gap")} / 2`, 0]];
      const seat = { hole: { d: bush.outer }, fit: { d: bush.outer, zone: "H7", why: "Seat of a guide bushing." } } as const;
      return {
        sizes: [thickness(base, "Foot plate thickness", 20), thickness(side, "Side plate thickness", 15), thickness(plate, "Guide plate thickness", 15), thickness(table, "Table thickness", 15)],
        derived: [
          { name: n("gap"), label: "Distance of the shafts, as built", is: `max(${n("rod_gap")}, ${cyl.e + 13 + bush.flange + 4})`, unit: "mm" },
          { name: n("tw"), label: "Table width, as built", is: `max(${n("table_w")}, ${n("gap")} + ${shaft + 40})`, unit: "mm" },
          { name: n("depth"), label: "Depth of the frame", is: cyl.e + 70, unit: "mm" },
          { name: n("side_x"), label: "Side plate from the middle", is: `${n("gap")} / 2 + ${bush.flange / 2 + 4} + ${side} / 2`, unit: "mm" },
          { name: n("low_z"), label: "Lower guide plate over the foot", is: `${n("stroke")} + ${12 + bush.thick + 4}`, unit: "mm" },
          { name: n("side_h"), label: "Side plate height", is: `ceil(max(${n("stroke")} + ${cyl.long + cyl.rear + 12}, ${n("low_z")} + ${2 * (bush.long - bush.thick) + 5}, 1.5 * ${n("off")} + ${n("low_z")} - ${plate} - ${bush.thick * 2}, ${n("high")} - ${table} - ${coupling + cyl.tip} - ${base}))`, unit: "mm" },
          { name: n("shaft_l"), label: "Guide shaft length", is: `${n("side_h")} + ${cyl.tip + coupling - 12}`, unit: "mm" },
          { name: n("guide_l"), label: "Guide length over both bushings", is: `${n("side_h")} + ${plate} + ${bush.thick * 2} - ${n("low_z")}`, unit: "mm" },
          { name: n("under"), label: "Gap under the low table", is: `${coupling + cyl.tip} - ${plate}`, unit: "mm" },
        ],
        parts: [
          {
            ...STEEL, id: n("frame"), name: "Foot Plate", does: "Carries the lift, and is bolted down.",
            blocks: [{ shape: "box", from: [`-${n("side_x")} - 50`, `-max(${n("depth")}, ${n("table_d")}) / 2`, 0], to: [`${n("side_x")} + 50`, `max(${n("depth")}, ${n("table_d")}) / 2`, base] }],
            ports: [
              port("floor", [0, 0, 0], "-z", { datum: { letter: "A", why: "The lift stands on this face." } }),
              port("top", [0, 0, base], "+z"),
              port("left", [`-${n("side_x")}`, 0, base], "+z", { controls: [{ kind: "parallelism", tol: 0.1, to: ["A"], why: "Both side plates must stand upright on it, or the guides jam." }] }),
              port("right", [n("side_x"), 0, base], "+z"),
              ...(host ? [] : [port("floor_holes", [0, 0, base], "+z", { grid: { n: [2, 2], pitch: [`2 * ${n("side_x")} + 60`, `max(${n("depth")}, ${n("table_d")}) - 40`] }, hole: { d: 11 } })]),
            ],
            features: finished("z", 10), places: [{ port: "floor", ...place }],
          },
          {
            ...ALU, id: n("side"), name: "Side Plate", does: "Holds the two guide plates apart.",
            blocks: [{ shape: "box", from: [`-${side} / 2`, `-${n("depth")} / 2`, 0], to: [`${side} / 2`, `${n("depth")} / 2`, n("side_h")] }],
            ports: [
              port("bottom", [0, 0, 0], "-z", { datum: { letter: "A", why: "The plate stands on this face." } }),
              port("top", [0, 0, n("side_h")], "+z", { controls: [{ kind: "parallelism", tol: 0.05, to: ["A"], why: "The upper guide plate must lie level, so that its bushings stand upright." }] }),
              port("inner", [`${side} / 2`, 0, `${n("low_z")} + ${plate} / 2`], "+x"),
            ],
            features: finished("x", 3), places: [{ port: "bottom", on: `${n("frame")}.left` }, { port: "bottom", on: `${n("frame")}.right`, turn: 180 }],
          },
          {
            ...ALU, id: n("top"), name: "Upper Guide Plate", does: "Holds the cylinder and the upper bushings.",
            blocks: [{ shape: "box", from: [`-${n("side_x")} - ${side} / 2`, `-${n("depth")} / 2`, 0], to: [`${n("side_x")} + ${side} / 2`, `${n("depth")} / 2`, plate] }],
            ports: [
              port("on_side", [`-${n("side_x")}`, 0, 0], "-z"),
              port("top", [0, 0, plate], "+z"),
              port("cylinder", [0, 0, 0], "-z", { hole: { d: cyl.collar }, fit: { d: cyl.collar, zone: "H11", why: "The cylinder's collar puts it in the middle between the guides." }, datum: { letter: "A", why: "The plate lies on the side plates with this face, and the cylinder hangs on it." } }),
              port("bushings", [0, 0, plate], "+z", { spots, ...seat, controls: [{ kind: "position", tol: 0.05, to: ["A"], why: "The bushings must match the distance of the shafts." }] }),
            ],
            features: finished("z", 3), places: [{ port: "on_side", on: `${n("side")}#1.top` }],
          },
          {
            ...ALU, id: n("low"), name: "Lower Guide Plate", does: "Holds the lower bushings.",
            blocks: [{ shape: "box", from: [`-${n("side_x")} + ${side} / 2`, `-${n("depth")} / 2`, 0], to: [`${n("side_x")} - ${side} / 2`, `${n("depth")} / 2`, plate] }],
            ports: [
              port("end", [`-${n("side_x")} + ${side} / 2`, 0, `${plate} / 2`], "-x"),
              port("bushings", [0, 0, 0], "-z", { spots, ...seat, datum: { letter: "A", why: "The bushings' flanges sit on this face." }, controls: [{ kind: "position", tol: 0.05, to: ["A"], why: "The bushings must match the distance of the shafts." }] }),
            ],
            features: [{ kind: "pocket", name: "window", from: [-(cyl.e + 13) / 2, -(cyl.e + 13) / 2, 0], to: [(cyl.e + 13) / 2, (cyl.e + 13) / 2, plate], opens: "+z", r: 6 }, ...finished("z", 3)!],
            places: [{ port: "end", on: `${n("side")}#1.inner` }],
          },
          {
            ...ALU, id: moves, name: "Lift Table", does: "Carries the load up and down.", colour: "accent",
            blocks: [{ shape: "box", from: [`-${n("tw")} / 2`, `-${n("table_d")} / 2`, 0], to: [`${n("tw")} / 2`, `${n("table_d")} / 2`, table] }],
            ports: [
              port("under", [0, 0, 0], "-z", { datum: { letter: "A", why: "The shafts and the coupling stand against this face." }, controls: [{ kind: "flatness", tol: 0.05, to: [], why: "The shafts are pulled against it and must come out parallel." }] }),
              port("shafts", [0, 0, 0], "-z", { spots }),
              port("top", [0, 0, table], "+z"),
            ],
            features: finished("z", 10), places: [{ port: "under", on: `${n("top")}.top`, gap: n("under") }],
          },
          bought(n("cylinder"), "Lift Cylinder", "Lifts the table.", "cylinder_body", { bore, stroke: n("stroke") }, [{ port: "front", on: `${n("top")}.cylinder`, turn: -90 }], "aluminium"),
          {
            ...STEEL, id: n("coupling"), name: "Floating Coupling", does: "Pushes the table, and lets the rod find its own middle.", material: "C45", colour: "zinc",
            blocks: [{ shape: "round", at: [0, 0, 0], axis: "+z", length: coupling, d: hub }, { shape: "round", at: [0, 0, coupling - 9], axis: "+z", length: 9, d: hub + 16 }],
            ports: [port("rod", [0, 0, 0], "-z", { hole: { thread: cyl.thread, depth: Math.ceil(cyl.threadLong + 3) } }), port("top", [0, 0, coupling], "+z", { ra: { um: 1.6, why: "It slides a little on the table when the rod finds its middle." } })],
            features: [...(["+y", "-y"] as const).map((opens) => ({ kind: "pocket" as const, name: opens === "+y" ? "flat_back" : "flat_front", from: [-hub / 2, opens === "+y" ? flats / 2 : -hub / 2, 3] as [number, number, number], to: [hub / 2, opens === "+y" ? hub / 2 : -flats / 2, 14] as [number, number, number], opens })), ...finished("z")!],
            places: [{ port: "top", on: `${moves}.under` }],
          },
          {
            ...ALU, id: n("ring"), name: "Coupling Ring", does: "Holds the coupling at the table, with play to all sides.",
            blocks: [{ shape: "round", at: [0, 0, 0], axis: "+z", length: 5.8, d: hub + 50, bore: hub + 2 }, { shape: "round", at: [0, 0, 5.8], axis: "+z", length: 9.2, d: hub + 50, bore: hub + 18 }],
            ports: [port("top", [0, 0, 15], "+z"), port("under", [0, 0, 0], "-z")],
            features: finished("z"), places: [{ port: "top", on: `${moves}.under` }],
          },
          bought(n("rod"), "Cylinder Rod", "Pushes the coupling.", "cylinder_rod", { bore, stroke: n("stroke"), nut: "yes" }, [{ port: "tip", on: `${n("coupling")}.rod` }]),
          bought(n("shaft"), "Guide Shaft", "Guides the table.", "shaft", { d: shaft, length: n("shaft_l"), thread: ENDS[shaft]! }, [{ port: "top", on: `${moves}.shafts` }]),
          bought(n("bushing"), "Guide Bushing", "Lets a guide shaft slide.", "flange_bushing", { d: shaft }, [{ port: "flange", on: `${n("top")}.bushings` }, { port: "flange", on: `${n("low")}.bushings` }]),
        ],
        joint: { name: "Lift", kind: "slide", axis: "+z", from: 0, to: n("stroke"), drive: `${n("cylinder")}: air cylinder` },
        sums: [{ id: n("guides"), name: "Guide length to overhang", formula: "L / e ≥ 1.5", is: `${n("guide_l")} / max(${n("off")}, 1)`, unit: "none", atLeast: 1.5, why: "The guide must be at least 1.5 times as long as the load is off the middle, or it can jam." }],
        screws: [
          { id: n("s_side"), thread: "M6", through: n("frame"), into: n("side"), n: 2 },
          { id: n("s_top"), thread: "M6", through: n("top"), into: n("side"), n: 2 },
          { id: n("s_low"), thread: "M6", through: n("side"), into: n("low"), n: 2 },
          { id: n("p_side"), pin: 6, through: n("frame"), into: n("side") },
          { id: n("p_top"), pin: 6, through: n("top"), into: n("side") },
          { id: n("p_low"), pin: 6, through: n("side"), into: n("low") },
          { id: n("s_cyl"), thread: threadIn("cylinder_body", { bore, stroke: 100 }, "front_holes"), through: n("top"), into: n("cylinder") },
          { id: n("s_bush_top"), thread: bushingScrew(shaft), through: n("bushing"), into: n("top") },
          { id: n("s_bush_low"), thread: bushingScrew(shaft), through: n("bushing"), into: n("low") },
          { id: n("s_shaft"), thread: ENDS[shaft]!, through: moves, into: n("shaft") },
          { id: n("s_ring"), thread: "M6", through: n("ring"), into: moves, n: 4, circle: { d: hub + 34, from: 45 } },
        ],
      };
    },
  },
  rotary_base: {
    about: "An air rotary drive on a foot plate, and a round plate or arm screwed on its flange. What turns is the flange and all that sits on it. For a turn of up to 200 degrees about an upright axis: 180 as it comes",
    ports: "table: top, under (give it blocks of your own for an arm, and keep the round boss under it). foot: bottom, top",
    with: {
      size: { label: "Size of the drive", usual: 35, min: 25, max: 50, unit: "none", from: [25, 35, 50], says: "drive size, for 5, 16 and 53 Nm at 6 bar: take twice what it needs" },
      angle: { label: "Turn", usual: 90, min: 5, max: 200, unit: "deg", says: "how far it turns" },
      table_d: { label: "Turning plate", usual: 200, min: 80, max: 800, says: "diameter of the round plate" },
      table_t: { label: "Turning plate thickness", usual: 15, min: 12, max: 40, says: "its thickness" },
    },
    write({ name: n, moves, choice, place }) {
      const size = choice("size");
      const body = stockPart("rotary_drive_body", { size }).sizes;
      const centre = stockPart("rotary_drive_flange", { size }).sizes.centre as { d: number; depth: number };
      const [x, y] = [num(body, "long") / 2 + num(body, "cover") + 5, num(body, "w") / 2 + 25];
      const boss = centre.depth - 0.6;
      return {
        derived: [],
        parts: [
          {
            ...ALU, id: n("foot"), name: "Drive Foot", does: "Carries the rotary drive, and can be screwed down beside it.",
            blocks: [{ shape: "box", from: [-x, -y, 0], to: [x, y, 15] }],
            ports: [port("bottom", [0, 0, 0], "-z", { datum: { letter: "A", why: "The foot sits on this face." } }), port("top", [0, 0, 15], "+z", { controls: [{ kind: "parallelism", tol: 0.05, to: ["A"], why: "The axis of the drive must stand upright on it." }] })],
            features: finished("z", 6), places: [{ port: "bottom", ...place }],
          },
          bought(n("drive"), "Rotary Drive", "Turns what sits on its flange.", "rotary_drive_body", { size }, [{ port: "base", on: `${n("foot")}.top` }]),
          bought(moves, "Drive Flange", "The turning flange of the drive.", "rotary_drive_flange", { size }, [{ port: "seat", on: `${n("drive")}.flange` }]),
          {
            ...ALU, id: n("table"), name: "Turning Plate", does: "Carries what turns.", colour: "accent",
            blocks: [{ shape: "round", at: [0, 0, 0], axis: "+z", length: n("table_t"), d: n("table_d") }, { shape: "round", at: [0, 0, -boss], axis: "+z", length: boss + 1, d: centre.d }],
            ports: [port("under", [0, 0, 0], "-z", { fit: { d: centre.d, zone: "h7", why: "The boss in the flange puts it in the middle." }, datum: { letter: "A", why: "It sits on the flange with this face." } }), port("top", [0, 0, n("table_t")], "+z")],
            features: finished("z"), places: [{ port: "under", on: `${moves}.face` }],
          },
        ],
        joint: { name: "Turn", kind: "turn", axis: "+z", from: 0, to: n("angle"), drive: `${n("drive")}: rotary drive` },
        sums: [],
        screws: [
          { id: n("s_drive"), thread: threadIn("rotary_drive_body", { size }, "base_holes"), through: n("foot"), into: n("drive") },
          { id: n("s_table"), thread: threadIn("rotary_drive_flange", { size }, "holes"), through: n("table"), into: moves },
        ],
      };
    },
  },
  guided_push: {
    about: "A guided cylinder on a foot plate, with a plate on its front that pushes out along +x: a pusher, a stopper, or a short lift when the foot stands upright on a side face. Its own guide takes side load and keeps the plate from turning",
    ports: "plate: face (+x), back. foot: bottom, top. What moves is the cylinder's front plate, with the pushing plate on it",
    with: {
      stroke: { label: "Stroke", usual: 100, min: 20, max: 200, from: [20, 25, 30, 40, 50, 80, 100, 125, 160, 200], says: "its stroke, at most 100 with bore 20 and 25, and no 20, 30 or 40 from bore 40 on. Take the next longer one, your joint may stop earlier" },
      bore: { label: "Cylinder bore", usual: 32, min: 20, max: 63, from: GUIDED_BORES, says: "cylinder bore" },
      plate_w: { label: "Pushing plate width", usual: 120, min: 60, max: 800, says: "along y" },
      plate_h: { label: "Pushing plate height", usual: 60, min: 36, max: 600, says: "along z" },
      plate_t: { label: "Pushing plate thickness", usual: 12, min: 10, max: 40, says: "its thickness" },
      lift: { label: "Pushing plate over the axis", usual: 0, min: -200, max: 200, says: "how much higher its middle is than the cylinder's" },
    },
    write({ name: n, moves, choice, place }) {
      const chosen = { bore: choice("bore"), stroke: choice("stroke") };
      const body = stockPart("guided_cylinder_body", chosen);
      const [wide, long] = [num(body.sizes, "w"), num(body.sizes, "length")];
      const mount = body.ports.find((one) => one.name === "mount")!.at[2] as number;
      const [half, high] = [`${n("plate_w")} / 2`, `${n("plate_h")} / 2`];
      return {
        derived: [],
        parts: [
          {
            ...ALU, id: n("foot"), name: "Cylinder Foot", does: "Carries the guided cylinder, and can be screwed down beside it.",
            // It ends behind the cylinder's front, so that the pushing plate may reach lower.
            blocks: [{ shape: "box", from: [-long - 5, -wide / 2 - 25, 0], to: [-2, wide / 2 + 25, 15] }],
            ports: [port("bottom", [-long / 2, 0, 0], "-z", { datum: { letter: "A", why: "The foot sits on this face." } }), port("top", [mount, 0, 15], "+z", { controls: [{ kind: "parallelism", tol: 0.05, to: ["A"], why: "The cylinder must push along the face it stands on." }] })],
            features: finished("z", 6), places: [{ port: "bottom", ...place }],
          },
          bought(n("cylinder"), "Guided Cylinder", "Pushes and guides the plate.", "guided_cylinder_body", chosen, [{ port: "mount", on: `${n("foot")}.top`, turn: 90 }], "aluminium"),
          bought(moves, "Front Plate", "The moving plate of the guided cylinder, with its rods.", "guided_cylinder_plate", chosen, [{ port: "seat", on: `${n("cylinder")}.rod` }]),
          {
            ...ALU, id: n("plate"), name: "Pushing Plate", does: "Meets what is pushed or stopped.", colour: "accent",
            blocks: [{ shape: "box", from: [0, `-${half}`, `-${high}`], to: [n("plate_t"), half, high] }],
            ports: [port("back", [0, 0, `-${n("lift")}`], "-x", { along: "-y", datum: { letter: "A", why: "It sits on the cylinder's plate with this face." } }), port("face", [n("plate_t"), 0, 0], "+x")],
            features: finished("x", 6), places: [{ port: "back", on: `${moves}.face` }],
          },
        ],
        joint: { name: "Push", kind: "slide", from: 0, to: chosen.stroke, drive: `${n("cylinder")}: guided air cylinder` },
        sums: [],
        screws: [
          { id: n("s_cyl"), thread: threadIn("guided_cylinder_body", chosen, "mount_holes"), through: n("foot"), into: n("cylinder") },
          { id: n("s_plate"), thread: threadIn("guided_cylinder_plate", chosen, "holes"), through: n("plate"), into: moves },
        ],
      };
    },
  },
  clamp: {
    about: "A cylinder pushes a jaw, guided by two shafts, against a fixed jaw. All on one foot plate. The fixed jaw's face is at x = 0 of the foot, and the moving jaw closes along -x: `turn` turns it",
    ports: "jaw: face (-x), back. fixed: face (+x), top. foot: bottom, top (in the middle between the open jaws)",
    with: {
      open: { label: "Opening", usual: 80, min: 10, max: 400, says: "between the jaws when open" },
      stroke: { label: "Jaw stroke", usual: 40, min: 5, max: 200, says: "how far the jaw moves: less than `open`" },
      high: { label: "Grip height", usual: 60, min: 0, max: 400, says: "middle of the jaws over the foot, 50 or more" },
      jaw_h: { label: "Jaw height", usual: 40, min: 30, max: 120, says: "height of a jaw's face" },
      jaw_w: { label: "Jaw width", usual: 110, min: 60, max: 400, says: "along y" },
      bore: BORE,
    },
    write({ name: n, moves, choice, place }) {
      const bore = choice("bore");
      const shaft = bore < 50 ? 12 : 16;
      const [cyl, bush] = [cylinderFacts(bore), bushingFacts(shaft)];
      const [wall, gap] = [15, cyl.e + bush.flange + 4];
      const [half, top] = [`${n("width")} / 2`, `${n("axis_h")} + ${n("jaw_h")} / 2`];
      const behind = `${n("open")} + 20 + ${cyl.tip}`;
      const spots: PlanPort["spots"] = [[-gap / 2, 0], [gap / 2, 0]];
      return {
        derived: [
          { name: n("width"), label: "Jaw width, as built", is: `max(${n("jaw_w")}, ${gap + Math.max(bush.flange, shaft + 16)})`, unit: "mm" },
          { name: n("axis_h"), label: "Grip height, as built", is: `max(${n("high")}, ${Math.ceil(cyl.e / 2 + 20)}, ${n("jaw_h")} / 2 + 5)`, unit: "mm" },
          { name: n("shaft_l"), label: "Guide shaft length", is: `ceil(${n("stroke")} + ${cyl.tip + bush.thick + 5})`, unit: "mm" },
        ],
        parts: [
          {
            ...ALU, id: n("foot"), name: "Clamp Foot", does: "Carries the clamp.",
            blocks: [{ shape: "box", from: [-75, `-${half} - 25`, 0], to: [`${behind} + 55`, `${half} + 25`, 15] }],
            ports: [
              port("bottom", [0, 0, 0], "-z", { datum: { letter: "A", why: "The clamp sits on this face." } }),
              port("top", [`${n("open")} / 2`, 0, 15], "+z"),
              port("fixed_seat", [0, 0, 15], "+z"),
              port("bracket_seat", [behind, 0, 15], "+z"),
            ],
            features: finished("z", 8), places: [{ port: "bottom", ...place }],
          },
          {
            ...STEEL, id: n("fixed"), name: "Fixed Jaw", does: "Takes the force of the clamp.", material: "C45", colour: "steel",
            blocks: [{ shape: "box", from: [-20, `-${half}`, 0], to: [0, half, top] }, { shape: "box", from: [-65, `-${half}`, 0], to: [-20, half, 15] }],
            ports: [port("bottom", [0, 0, 0], "-z", { datum: { letter: "A", why: "It sits on this face." } }), port("face", [0, 0, n("axis_h")], "+x", { controls: [{ kind: "perpendicularity", tol: 0.05, to: ["A"], why: "The clamped part must lie flat against it." }] }), port("top", [-10, 0, top], "+z")],
            features: finished("y"), places: [{ port: "bottom", on: `${n("foot")}.fixed_seat` }],
          },
          {
            ...ALU, id: n("bracket"), name: "Cylinder Bracket", does: "Holds the cylinder and the bushings.",
            blocks: [{ shape: "box", from: [-wall, `-${half}`, 0], to: [0, half, `max(${top}, ${n("axis_h")} + ${Math.ceil(cyl.e / 2 + 2)})`] }, { shape: "box", from: [0, `-${half}`, 0], to: [45, half, 15] }],
            ports: [
              port("bottom", [0, 0, 0], "-z", { datum: { letter: "A", why: "It sits on this face." } }),
              port("front", [-wall, 0, n("axis_h")], "-x", { along: "+y" }),
              port("cylinder", [0, 0, n("axis_h")], "+x", { along: "+y", hole: { d: cyl.collar }, fit: { d: cyl.collar, zone: "H11", why: "The cylinder's collar puts it in the middle between the guides." }, controls: [{ kind: "perpendicularity", tol: 0.05, to: ["A"], why: "The jaw must close straight against the fixed one." }] }),
              port("bushings", [0, 0, n("axis_h")], "+x", { along: "+y", spots, hole: { d: bush.outer }, fit: { d: bush.outer, zone: "H7", why: "Seat of a guide bushing." } }),
            ],
            features: finished("y"), places: [{ port: "bottom", on: `${n("foot")}.bracket_seat` }],
          },
          {
            ...STEEL, id: moves, name: "Moving Jaw", does: "Pushes the part against the fixed jaw.", material: "C45", colour: "accent",
            blocks: [{ shape: "box", from: [0, `-${half}`, `-${n("jaw_h")} / 2`], to: [20, half, `${n("jaw_h")} / 2`] }],
            ports: [
              port("face", [0, 0, 0], "-x"),
              port("back", [20, 0, 0], "+x", { along: "+y", datum: { letter: "A", why: "The shafts stand against this face." } }),
              port("rod", [20, 0, 0], "+x", { along: "+y", hole: { thread: cyl.thread } }),
              port("shafts", [20, 0, 0], "+x", { along: "+y", spots }),
            ],
            features: finished("x", 3), places: [{ port: "back", on: `${n("bracket")}.front`, gap: cyl.tip - wall }],
          },
          bought(n("cylinder"), "Clamp Cylinder", "Closes the jaw.", "cylinder_body", { bore, stroke: n("stroke") }, [{ port: "front", on: `${n("bracket")}.cylinder`, turn: 90 }], "aluminium"),
          bought(n("rod"), "Cylinder Rod", "Pushes the jaw.", "cylinder_rod", { bore, stroke: n("stroke"), nut: "yes" }, [{ port: "tip", on: `${moves}.rod` }]),
          bought(n("shaft"), "Guide Shaft", "Guides the jaw.", "shaft", { d: shaft, length: n("shaft_l"), thread: ENDS[shaft]! }, [{ port: "top", on: `${moves}.shafts` }]),
          bought(n("bushing"), "Guide Bushing", "Lets a guide shaft slide.", "flange_bushing", { d: shaft }, [{ port: "flange", on: `${n("bracket")}.bushings` }]),
        ],
        joint: { name: "Clamp", kind: "slide", from: 0, to: n("stroke"), drive: `${n("cylinder")}: air cylinder` },
        sums: [{ id: n("force"), name: "Clamping force at 6 bar", formula: "F = p · A · η", is: `0.6 * pi / 4 * ${bore} ^ 2 * 0.8`, unit: "N", why: "What the jaw presses with, at 80 % of what the bore gives." }, { id: n("way"), name: "Gap left at the end of the stroke", formula: "s = opening - stroke", is: `${n("open")} - ${n("stroke")}`, unit: "mm", atLeast: 0, why: "The jaws may not meet before the stroke ends." }],
        screws: [
          { id: n("s_fixed"), thread: "M6", through: n("foot"), into: n("fixed"), n: 4 },
          { id: n("s_bracket"), thread: "M6", through: n("foot"), into: n("bracket"), n: 4 },
          { id: n("p_fixed"), pin: 6, through: n("foot"), into: n("fixed") },
          { id: n("p_bracket"), pin: 6, through: n("foot"), into: n("bracket") },
          { id: n("s_cyl"), thread: threadIn("cylinder_body", { bore, stroke: 100 }, "front_holes"), through: n("bracket"), into: n("cylinder") },
          { id: n("s_bush"), thread: bushingScrew(shaft), through: n("bushing"), into: n("bracket") },
          { id: n("s_shaft"), thread: ENDS[shaft]!, through: moves, into: n("shaft") },
        ],
      };
    },
  },
};

/** The ready groups as Kinora reads them. */
export const groupList = (): string =>
  Object.entries(GROUPS)
    .map(([group, { about, ports, with: numbers }]) => `${group}: ${about}.\n  with: ${Object.entries(numbers).map(([name, { says, from, usual }]) => `${name} (${says}${from ? `: ${from.join(", ")}` : ""}${usual ? `; usual ${usual}` : ""})`).join(", ")}\n  ports: ${ports}`)
    .join("\n");

/** What one group brings into a plan, and its screws apart: a layout has none yet. */
export function written(entry: PlanGroup, plan: Pick<MakePlan, "joints" | "parts">): { change: MakePlanChange; screws: PlanScrews[] } {
  const group = GROUPS[entry.group];
  const name = (of: string) => `${entry.id}_${of}`;
  const unknown = Object.keys(entry.with).filter((key) => !(key in group.with));
  if (unknown.length > 0) throw new Error(`${entry.group} has no "${unknown.join('", "')}". It has: ${Object.keys(group.with).join(", ")}`);
  const sizes: MakePlan["sizes"] = [];
  const derived: MakePlan["derived"] = [];
  for (const [key, { label, usual, min, max, unit = "mm", from }] of Object.entries(group.with)) {
    const value = entry.with[key] ?? usual;
    if (from) {
      if (!from.includes(Number(value))) throw new Error(`"${key}" of ${entry.group} is one of ${from.join(", ")}, not ${value}`);
    } else if (typeof value === "string" && !Number.isFinite(Number(value))) derived.push({ name: name(key), label, is: value, unit });
    else if (Number(value) < min || Number(value) > max) throw new Error(`"${key}" of ${entry.group} goes from ${min} to ${max}, not ${value}`);
    else if (key in entry.with || usual > 0) sizes.push({ name: name(key), label, value: Number(value), min, max, unit, why: key in entry.with ? "Chosen for this machine." : "The usual value of this group." });
    else derived.push({ name: name(key), label, is: 0, unit });
  }
  const moves = entry.moves ?? name("moving");
  const { id: _id, group: _group, with: chosen, moves: _moves, screwed: _screwed, ...place } = entry;
  const host = entry.on === "ground" ? null : entry.on.split(".")[0]!;
  // Pins need a part made for them: on a profile or a bought part the group is set by eye.
  const placed = plan.parts.some(({ id, kind }) => id === host?.split("#")[0] && kind === "made");
  const made = group.write({ name, moves, choice: (key) => Number(chosen[key] ?? group.with[key]!.usual), place, host });
  // A joint that is there already, such as the idea's, stays as it is. It only hears what drives it.
  const known = plan.joints.find((joint) => joint.part === moves);
  if (known && known.kind !== made.joint.kind) throw new Error(`"${known.id}" moves "${moves}" as a ${known.kind}, and ${entry.group} brings a ${made.joint.kind}`);
  return { change: { sizes: [...sizes, ...(made.sizes ?? [])], derived: [...derived, ...made.derived], parts: made.parts, sums: made.sums, joints: [known ? { ...known, drive: made.joint.drive } : { id: name("move"), part: moves, ...made.joint }] }, screws: [...made.screws, ...(host ? [{ id: name("s_foot"), thread: "M6" as const, through: made.parts[0]!.id, into: host, n: 4 }] : []), ...(host && placed ? [{ id: name("p_foot"), pin: 6 as const, through: made.parts[0]!.id, into: host }] : [])] };
}

/** Writes new and changed groups into a plan. The screws come along only when `whole`: a layout gets them when its details begin. */
export function withGroups(plan: MakePlan, groups: readonly PlanGroup[], whole: boolean): MakePlan {
  return groups.reduce((before, entry) => {
    const { change, screws } = written(entry, before);
    return changePlan(before, { ...change, groups: [{ ...entry, ...(whole && { screwed: true }) }], ...(whole && { screws }) });
  }, plan);
}

/** `plan` with a step put in, its groups first, so that the rest of the step can build on their parts. What can't be written stays out, and is told. */
export function drawn(plan: MakePlan, { groups = [], ...change }: MakePlanChange, whole: boolean): { plan: MakePlan; faults: Problem[] } {
  const faults: Problem[] = [];
  let next = plan;
  for (const sent of groups as Partial<PlanGroup>[]) {
    const old = next.groups?.find(({ id }) => id === sent.id);
    const { data: entry, faults: unread } = readAs(PlanGroup, { ...old, ...sent, with: { ...old?.with, ...sent.with }, screwed: undefined });
    const wrong = unread.map(({ about, text }) => ({ about: `groups[${sent.id}].${about}`, text }));
    if (entry) attemptsInto(wrong)(entry.id, () => (next = withGroups(next, [entry], whole)));
    faults.push(...wrong);
  }
  return { plan: changePlan(next, change), faults };
}

/** The screws of the groups a layout brought, for its details. What is gone since then gets none. */
export function screwGroups(plan: MakePlan): MakePlan {
  const waiting = (plan.groups ?? []).filter(({ screwed }) => !screwed);
  const there = new Set(plan.parts.map(({ id }) => id));
  return waiting.reduce((before, entry) => changePlan(before, { groups: [{ ...entry, screwed: true }], screws: written(entry, before).screws.filter(({ through, into }) => [through, into].every((id) => there.has(id.split(/[#.]/)[0]!))) }), plan);
}
