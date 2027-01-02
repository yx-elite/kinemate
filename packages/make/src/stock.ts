import type { PlanPort } from "@kinemate/schema";
import { rulingOf } from "./catalogue.ts";
import { guidedBody, guidedPlate } from "./stock-guided.ts";
import { angleBracket, endCap, gusset, hammerBolt, interiorBracket, profile, profileFastener, slotNut } from "./stock-profile.ts";
import { rotaryBody, rotaryFlange } from "./stock-rotary.ts";
import { FASTENERS } from "./stock-screws.ts";
import { airFitting } from "./stock-air.ts";
import { type AirPorts, box, down, keyIn, long, portOf, round, SPOT, square, type StockItem, type StockPart, threadOf, THREADS, up, type With } from "./stock-shapes.ts";
import { stopperBody, stopperHead } from "./stock-stopper.ts";
import type { Teeth } from "./teeth.ts";

export { type SizedBy, type StockPart, type StockSizes, threadOf, THREADS } from "./stock-shapes.ts";

/**
 * Cylinders to ISO 15552 by their bore, mm. Each number was read in the maker's public data sheet named in `from`, and is written
 * here under the letters of that sheet, so you can find it again. The drawing made from them is our own.
 * `tg` pitch of the mounting threads `rt`, `bg` their depth, `e` outer size, `l8` length without the stroke, `wh` how far the rod
 * stands out, `b` and `vd` the round collar on the front, `l2` how far the cap on it reaches, `va` the collar at the rear, `kk` rod
 * thread and `a` its length, `g` how thick a cover is, `ee` the air connection, `pl` how far it is from the face and `u1` from the
 * middle, `u2` and `l7` where the cushioning screw is beside it, `l3` how deep the key of a cover screw is, `sw1` the rod's flats,
 * `sw2` its nut and `sw3` that key.
 */
const ISO_15552 = {
  Festo: {
    from: "Festo data sheet DSBC, 2024/11, page 21",
    code: (bore: number, stroke: number) => `DSBC-${bore}-${stroke}-PPVA-N3`,
    bores: {
      32: { mm: 12, tg: 32.5, e: 45, rt: "M6", bg: 16, wh: 25, l8: 94, b: 30, vd: 10, l2: 18, va: 4, kk: "M10x1.25", a: 22, g: 28, ee: "G1/8", pl: 19.5, u1: 5.25, u2: 5.7, l7: 6.5, l3: 5, sw1: 10, sw2: 17, sw3: 6 },
      40: { mm: 16, tg: 38, e: 54, rt: "M6", bg: 16, wh: 28.7, l8: 105, b: 35, vd: 10.5, l2: 21.3, va: 4, kk: "M12x1.25", a: 24, g: 33, ee: "G1/4", pl: 22.5, u1: 4, u2: 8, l7: 7.5, l3: 5, sw1: 13, sw2: 19, sw3: 6 },
      50: { mm: 20, tg: 46.5, e: 64, rt: "M8", bg: 16, wh: 35.6, l8: 106, b: 40, vd: 11.5, l2: 26.8, va: 4, kk: "M16x1.5", a: 32, g: 33, ee: "G1/4", pl: 22.5, u1: 5.5, u2: 10.4, l7: 9.5, l3: 5, sw1: 17, sw2: 24, sw3: 8 },
      63: { mm: 20, tg: 56.5, e: 75, rt: "M8", bg: 16, wh: 35.9, l8: 121, b: 45, vd: 15, l2: 27, va: 4, kk: "M16x1.5", a: 32, g: 40.5, ee: "G3/8", pl: 27.5, u1: 6.25, u2: 12.75, l7: 9, l3: 5, sw1: 17, sw2: 24, sw3: 8 },
    },
  },
  SMC: {
    from: "SMC catalogue CP96, page 7",
    code: null,
    bores: {
      32: { mm: 12, tg: 32.5, e: 47, rt: "M6", bg: 16, wh: 26, l8: 94, b: 30, vd: 4, kk: "M10x1.25", a: 22 },
      40: { mm: 16, tg: 38, e: 54, rt: "M6", bg: 16, wh: 30, l8: 105, b: 35, vd: 4, kk: "M12x1.25", a: 24 },
      50: { mm: 20, tg: 46.5, e: 66, rt: "M8", bg: 16, wh: 37, l8: 106, b: 40, vd: 4, kk: "M16x1.5", a: 32 },
      63: { mm: 20, tg: 56.5, e: 77, rt: "M8", bg: 16, wh: 37, l8: 121, b: 45, vd: 4, kk: "M16x1.5", a: 32 },
    },
  },
} as const;
const MAKERS = ["Festo", "SMC"] as const;
/** What the SMC page above doesn't say: our own numbers, never said to be the maker's. */
const OUR_OWN = {
  32: { l2: 4, va: 4, g: 27, ee: "G1/8", pl: 14, u1: 0, u2: 0, l7: 0, l3: 4, sw1: 10, sw2: 17, sw3: 6 },
  40: { l2: 4, va: 4, g: 30, ee: "G1/4", pl: 15, u1: 0, u2: 0, l7: 0, l3: 4, sw1: 13, sw2: 19, sw3: 6 },
  50: { l2: 4, va: 4, g: 30, ee: "G1/4", pl: 15, u1: 0, u2: 0, l7: 0, l3: 4, sw1: 17, sw2: 24, sw3: 8 },
  63: { l2: 4, va: 4, g: 34, ee: "G3/8", pl: 17, u1: 0, u2: 0, l7: 0, l3: 4, sw1: 17, sw2: 24, sw3: 8 },
} as const;
/** How high the thin nut of a rod thread is, ISO 4035. */
const THIN_NUT: Record<string, number> = { "M10x1.25": 5, "M12x1.25": 6, "M16x1.5": 8 };

/**
 * Compact cylinders to ISO 21287, read the same way. `za` length without the stroke, `wh` how far the rod stands out (ZB - ZA), `d5` and
 * `pw` the wide start of a mounting hole, before its thread, `j` how far an air connection is from the middle, `d1` and `t2` the hole
 * for a centring pin at the rear, `st` the rod's flats, `kf` the thread in the rod and `af` its depth.
 */
const ISO_21287 = {
  from: "Festo data sheet ADN, 2024/11, page 21; thread in the rod: ISO 21287, table 2",
  code: (bore: number, stroke: number) => `ADN-${bore}-${stroke}-I-P-A`,
  bores: {
    20: { mm: 10, tg: 22, e: 35.5, rt: "M5", bg: 19.5, wh: 5.5, za: 37, kf: "M6", af: 10, g: 12, ee: "M5", pl: 6, j: 2.6, d5: 9, pw: 5, d1: 9, t2: 2.1, st: 9 },
    25: { mm: 10, tg: 26, e: 39.5, rt: "M5", bg: 19.5, wh: 5.5, za: 39, kf: "M6", af: 10, g: 12, ee: "M5", pl: 6, j: 2.6, d5: 9, pw: 5, d1: 9, t2: 2.1, st: 9 },
    32: { mm: 12, tg: 32.5, e: 47, rt: "M6", bg: 26, wh: 6, za: 44, kf: "M8", af: 12, g: 15, ee: "G1/8", pl: 8.2, j: 6, d5: 9, pw: 5, d1: 9, t2: 2.1, st: 10 },
    40: { mm: 12, tg: 38, e: 54.5, rt: "M6", bg: 26, wh: 6.1, za: 45, kf: "M8", af: 12, g: 15, ee: "G1/8", pl: 8.2, j: 8, d5: 9, pw: 5, d1: 9, t2: 2.1, st: 10 },
    50: { mm: 16, tg: 46.5, e: 65.5, rt: "M8", bg: 27, wh: 7.7, za: 45, kf: "M10", af: 16, g: 15, ee: "G1/8", pl: 8.2, j: 8, d5: 12, pw: 5, d1: 12, t2: 2.6, st: 13 },
    63: { mm: 16, tg: 56.5, e: 75.5, rt: "M8", bg: 27, wh: 7.5, za: 49, kf: "M10", af: 16, g: 15, ee: "G1/8", pl: 8.2, j: 11.5, d5: 12, pw: 5, d1: 12, t2: 2.6, st: 13 },
  },
} as const;
/** The cylinders of the list by bore: their rod, the thicker one where two kinds have that bore, and the most they go. */
export const CYLINDERS = [20, 25, 32, 40, 50, 63].map((bore) => ({ bore, rod: Math.max(ISO_21287.bores[bore as 32].mm, (ISO_15552.Festo.bores as Record<number, { mm: number }>)[bore]?.mm ?? 0) }));

/**
 * Flange nuts of ball screws: screw diameter, lead and ball, body and flange diameter, the flange's thickness, the whole length, the
 * bolt circle with its holes, and how wide the flange is over its two flats.
 */
export const BALL_NUTS = {
  "16x5": { d: 16, lead: 5, ball: 3.175, body: 28, flange: 48, thick: 10, length: 50, circle: 38, hole: 5.5, flat: 40 },
  "16x10": { d: 16, lead: 10, ball: 3.175, body: 28, flange: 48, thick: 10, length: 57, circle: 38, hole: 5.5, flat: 40 },
  "20x5": { d: 20, lead: 5, ball: 3.175, body: 36, flange: 58, thick: 10, length: 51, circle: 47, hole: 6.6, flat: 44 },
  "25x5": { d: 25, lead: 5, ball: 3.175, body: 40, flange: 62, thick: 10, length: 51, circle: 51, hole: 6.6, flat: 48 },
  "25x10": { d: 25, lead: 10, ball: 4.762, body: 40, flange: 62, thick: 12, length: 85, circle: 51, hole: 6.6, flat: 48 },
  "32x5": { d: 32, lead: 5, ball: 3.175, body: 50, flange: 80, thick: 12, length: 52, circle: 65, hole: 9, flat: 62 },
  "32x10": { d: 32, lead: 10, ball: 6.35, body: 50, flange: 80, thick: 12, length: 90, circle: 65, hole: 9, flat: 62 },
} as const;
const BALL_NUT_SIZES = Object.keys(BALL_NUTS) as (keyof typeof BALL_NUTS)[];

/** Deep groove ball bearings, ISO 15 series 10 and 02: bore, outer diameter, width. */
const BEARINGS = { "608": [8, 22, 7], "6000": [10, 26, 8], "6001": [12, 28, 8], "6002": [15, 32, 9], "6003": [17, 35, 10], "6004": [20, 42, 12], "6005": [25, 47, 12], "6006": [30, 55, 13], "6200": [10, 30, 9], "6201": [12, 32, 10], "6202": [15, 35, 11], "6203": [17, 40, 12], "6204": [20, 47, 14], "6205": [25, 52, 15], "6206": [30, 62, 16] } as const;

/** Linear bushings with a round flange, the usual metric size: outer diameter, length, flange, its thickness, pitch circle, screw hole. */
const BUSHINGS = { 8: [15, 24, 32, 5, 24, 3.5], 10: [19, 29, 40, 6, 29, 4.5], 12: [21, 30, 42, 6, 32, 4.5], 16: [28, 37, 48, 6, 38, 4.5], 20: [32, 42, 54, 8, 43, 5.5], 25: [40, 59, 62, 8, 51, 5.5] } as const;

/** Profile rail guides with a narrow block, HIWIN HGR and HGH..CA, catalogue GW-11 (2023/02), pages 36 and 39: rail width and height, hole pitch and its holes, carriage width, length and height over the rail's foot, its screw grid and thread. */
const RAILS = {
  15: { rw: 15, rh: 15, pitch: 60, hole: 4.5, head: 7.5, sink: 5.3, w: 34, l: 61.4, h: 28, grid: [26, 26], thread: "M4", deep: 5, screw: "M4" },
  20: { rw: 20, rh: 17.5, pitch: 60, hole: 6, head: 9.5, sink: 8.5, w: 44, l: 77.5, h: 30, grid: [36, 32], thread: "M5", deep: 6, screw: "M5" },
  25: { rw: 23, rh: 22, pitch: 60, hole: 7, head: 11, sink: 9, w: 48, l: 84, h: 40, grid: [35, 35], thread: "M6", deep: 8, screw: "M6" },
} as const;

/** The cylinder of ISO 15552 you chose, with the sizes of the maker you named, and where they come from. */
function cylinderOf(chosen: With) {
  const maker = chosen.choice("maker", MAKERS, "Festo");
  const { from, code, bores } = ISO_15552[maker];
  const bore = keyIn(bores, chosen.number("bore"), "bore");
  const stroke = long(chosen.number("stroke"), 2000, "stroke");
  const row = { ...OUR_OWN[bore], ...bores[bore] };
  const ours = maker === "Festo" ? "" : " The covers, the air connections and the keys are our own";
  return { maker, bore, stroke, ...row, length: row.l8 + stroke, screwed: maker === "Festo", ...(code && { code: code(bore, stroke) }), source: `${from}.${ours || " Drawn by us: the switch groove and the form of the covers are our own"}` };
}
/** The faces of a cylinder's body, with its threads in both, and where its rod goes. */
const cylinderPorts = (length: number, holes: Partial<PlanPort>): PlanPort[] => [up("front", 0), up("front_holes", 0, holes), up("rod", 0), down("rear", -length), down("rear_holes", -length, holes)];

/** The air connections in the side at +x of a cylinder: the front one draws its rod in. */
const cylinderAir = (thread: string, half: number, length: number, at: number, off: number): AirPorts => ({
  thread,
  usual: "flow_control",
  ports: [
    { name: "front", at: [half - SPOT, -off, -at], out: "+x", away: "-z" },
    { name: "rear", at: [half - SPOT, off, -length + at], out: "+x", away: "-z" },
  ],
});

/** The compact cylinder you chose. */
function compactOf(chosen: With) {
  const bore = keyIn(ISO_21287.bores, chosen.number("bore"), "bore");
  const stroke = long(chosen.number("stroke"), 500, "stroke");
  const row = ISO_21287.bores[bore];
  return { bore, stroke, ...row, length: row.za + stroke, code: ISO_21287.code(bore, stroke), source: `${ISO_21287.from}. Drawn by us: the switch grooves are our own` };
}

export const STOCK = {
  ...FASTENERS,
  dowel_pin: {
    about: "Hardened dowel pin m6, ISO 8734, or with a pull-out thread, ISO 8735",
    with: "d (3, 4, 5, 6, 8, 10, 12), length, type (plain, or threaded from d 6)",
    ports: "end (-z), top (+z). Place `end` on the hole's port with gap = -depth.",
    make(chosen) {
      const threaded = chosen.choice("type", ["plain", "threaded"], "plain") === "threaded";
      const kind = threaded ? rulingOf("pull_pin") : rulingOf("pin");
      const d = keyIn(kind.rows, chosen.number("d"), "d");
      const length = long(chosen.number("length"), kind.ranges[d]![1], "length");
      const pull = threaded ? rulingOf("pull_pin").rows[d]! : null;
      return { name: `${kind.name} ${d} m6 x ${length}`, sizes: { d, length, c: kind.rows[d]!.c, ...(pull && { thread: pull.thread, drill: THREADS[pull.thread].drill, threadDeep: pull.threadDeep, drillDeep: pull.drillDeep, sink: pull.sink }) }, blocks: [round(d, 0, length)], ports: [down("end", 0), up("top", length)], source: kind.standard, by: "standard" };
    },
  },
  locating_pin: {
    about: "Locating pin g6 with a shank n6, DIN 6321: round (B), or flattened (C) beside a round one",
    with: `d (${Object.keys(rulingOf("locating_pin").rows).join(", ")}), type (round, diamond)`,
    ports: "collar (-z, sits on the face), top (+z). The flats of a diamond look along x.",
    make(chosen) {
      const { rows, standard } = rulingOf("locating_pin");
      const d = keyIn(rows, chosen.number("d"), "d");
      const type = chosen.choice("type", ["round", "diamond"]);
      const row = rows[d]!;
      return { name: `Locating pin ${type === "round" ? "B" : "C"} ${d} x ${row.long}`, sizes: { type, d, ...row }, blocks: [round(d, 0, row.long), round(row.shank, -row.shankLong, 0)], ports: [down("collar", 0), up("top", row.long)], source: standard, by: "standard" };
    },
  },
  ball_bearing: {
    about: "Deep groove ball bearing, both sides sealed",
    with: `type (${Object.keys(BEARINGS).join(", ")})`,
    ports: "side (-z), other_side (+z). Its seat: outer ring H7 in the housing, shaft k6 or h6.",
    make(chosen) {
      const type = chosen.choice("type", Object.keys(BEARINGS) as (keyof typeof BEARINGS)[]);
      const [bore, outer, width] = BEARINGS[type];
      return { name: `Ball bearing ${type}-2RS`, sizes: { type, bore, outer, width }, blocks: [round(outer, 0, width, bore)], ports: [down("side", 0), up("other_side", width)], source: "ISO 15", by: "standard" };
    },
  },
  ball_nut: {
    about: "Flange nut of a ball screw. The screw is a made part with `teeth` of form ball_screw that names this nut's thread in `meshes`",
    with: `size (diameter x lead: ${Object.keys(BALL_NUTS).join(", ")})`,
    ports: "seat (-z, the face of its flange, with the round body going through the part behind it: that part needs a hole for it), holes (6 in the seat, for screws from the flange's side), front (+z, the flange's other face, where the screws' heads sit), bore (+z, on the axis)",
    make: (chosen) => {
      const size = chosen.choice("size", BALL_NUT_SIZES);
      const { d, lead, ball, body, flange, thick, length, circle, hole, flat } = BALL_NUTS[size];
      const spots = [-45, 0, 45, 135, 180, 225].map((a) => [Math.cos((a * Math.PI) / 180) * (circle / 2), Math.sin((a * Math.PI) / 180) * (circle / 2)] as [number, number]);
      const back = thick - length;
      const thread: Teeth = { kind: "teeth", name: "thread", form: "nut", at: [0, 0, back], axis: [0, 0, 1], start: [1, 0, 0], width: length, module: 0, count: 1, helix: 1, shift: 0, pressure: 0, thinner: 0, d, tip: d, root: d, phase: 0, lead, ball, worm: null, quality: "", meshes: null, mate: null };
      return {
        name: `Ball nut ${size}, flange d ${flange}`,
        sizes: { d, lead, ball, body, flange, thick, length, circle, hole, flat, bore: d + 0.6 },
        blocks: [round(body, back, 0, d + 0.6), round(flange, 0, thick, d + 0.6)],
        ports: [down("seat", 0), down("holes", 0, { spots, hole: { d: hole } }), up("front", thick), up("bore", thick)],
        thread,
        source: "usual sizes of flange nuts to DIN 69051-5, form B. Length and play of the bore are our own: compare with the maker's sheet",
        by: "usual",
      };
    },
  },
  cylinder_body: {
    about: "Air cylinder ISO 15552, standing body. Its rod is a part of its own: cylinder_rod with the same bore and stroke.",
    with: "bore (32, 40, 50, 63), stroke, maker (Festo, SMC): whose sizes; Festo when left out",
    ports: "front (+z, its mounting face, with the rod coming out), front_holes (4 threads in it), rear (-z), rear_holes (4 threads), rod (+z: the rod's `seat` goes here). A round collar d11 stands out of both faces: 30, 35, 40, 45 mm by bore, 18, 22, 27, 27 mm high in front (SMC: 4) and 4 mm at the rear. The part there needs a hole for it.",
    make(chosen) {
      const { bore, stroke, mm, tg, e, rt, bg, b, vd, l2, va, wh, g, ee, pl, u1, u2, l7, l3, sw3, length, screwed, code, source, maker } = cylinderOf(chosen);
      const holes = { ...square(tg), hole: { thread: rt, depth: bg } };
      return {
        name: `Cylinder ${bore} x ${stroke}, ISO 15552`,
        sizes: {
          ...{ bore, stroke, rod: mm, tg, e, mountDrill: threadOf(rt).drill, deep: bg, length, spigot: b, spigotHigh: vd, nose: l2, rearHigh: va, wh, g, ...portOf(ee, pl, u1) },
          // A screw beside each air connection, where the type has one. Its diameter is our own.
          ...{ cushion: screwed ? 5 + bore / 32 : 0, cushionAt: pl - l7, cushionOff: u2, coverHead: 2 * threadOf(rt).d - 1, coverKey: sw3, keyDeep: l3, grooves: [180] },
          ...(code && { code }),
        },
        blocks: [box(e, e, -length, 0), round(b, 0, Math.max(vd, l2)), round(b, -length - va, -length)],
        ports: cylinderPorts(length, holes),
        air: cylinderAir(ee, e / 2, length, pl, u1),
        source,
        maker, by: "maker",
      };
    },
  },
  cylinder_rod: {
    about: "The moving rod and piston of cylinder_body, drawn in",
    with: "bore, stroke, maker: the same as the body; nut (yes, no): the thin lock nut that comes with it, yes when something is screwed on the rod",
    ports: "seat (-z, on the body's `rod`), tip (+z, where what is screwed on starts: the shoulder, or the face of the nut on it), end (+z, the thread's end)",
    make(chosen) {
      const { bore, stroke, mm, wh, a, kk, l2, g, sw1, sw2, length, source, maker } = cylinderOf(chosen);
      const nut = chosen.choice("nut", ["yes", "no"] as const, "no") === "yes" ? THIN_NUT[kk]! : 0;
      const { d } = threadOf(kk);
      return {
        name: `Rod of cylinder ${bore} x ${stroke}`,
        sizes: { bore, stroke, rod: mm, wh, am: a, kk, d, length, g, nose: l2, rodKey: sw1, nut, nutKey: sw2 },
        blocks: [round(mm, 0, wh), round(d, wh, wh + a), ...(nut ? [round(sw2 * 1.1, wh, wh + nut)] : [])],
        ports: [down("seat", 0), up("tip", wh + nut), up("end", wh + a)],
        source: nut ? `${source}. Its nut: ISO 4035` : source,
        maker, by: "maker",
      };
    },
  },
  compact_cylinder_body: {
    about: "Compact air cylinder ISO 21287, standing body. Its rod is a part of its own: compact_cylinder_rod. No side load on the rod: add a guide.",
    with: "bore (20, 25, 32, 40, 50, 63), stroke (up to 500)",
    ports: "front (+z, its mounting face), front_holes (4 threads, which start 5 mm in: count that in a screw's length), rear (-z), rear_holes (4 threads, the same), rod (+z: the rod's `seat` goes here)",
    make(chosen) {
      const { bore, stroke, mm, tg, e, rt, bg, wh, g, ee, pl, j, d5, pw, d1, t2, length, code, source } = compactOf(chosen);
      const head = { d: d5, depth: pw };
      const holes = { ...square(tg), hole: { thread: rt, depth: bg, head } };
      return {
        name: `Compact cylinder ${bore} x ${stroke}, ISO 21287`,
        sizes: { bore, stroke, rod: mm, tg, e, mountDrill: threadOf(rt).drill, deep: bg, mountHead: head, length, wh, g, ...portOf(ee, pl, j), pin: d1, pinDeep: t2, grooves: bore < 32 ? [[90, 0], [180, 0], [270, 0]] : [[90, 0], [180, e * 0.17], [180, -e * 0.17], [270, 0]], code },
        blocks: [box(e, e, -length, 0)],
        ports: cylinderPorts(length, holes),
        air: cylinderAir(ee, e / 2, length, pl, j),
        source,
        maker: "Festo", by: "maker",
      };
    },
  },
  compact_cylinder_rod: {
    about: "The moving rod and piston of compact_cylinder_body, drawn in",
    with: "bore, stroke: the same as the body",
    ports: "seat (-z, on the body's `rod`), tip (+z, its end face with a thread in it: M6, M6, M8, M8, M10, M10 by bore)",
    make(chosen) {
      const { bore, stroke, mm, wh, kf, af, g, st, length, source } = compactOf(chosen);
      return { name: `Rod of compact cylinder ${bore} x ${stroke}`, sizes: { bore, stroke, rod: mm, wh, af, drill: threadOf(kf).drill, length, g, rodKey: st }, blocks: [round(mm, 0, wh)], ports: [down("seat", 0), up("tip", wh, { hole: { thread: kf, depth: af } })], source, maker: "Festo", by: "maker" };
    },
  },
  shaft: {
    about: "Hardened and ground round shaft h6, for linear bushings or bearings",
    with: "d (8, 10, 12, 16, 20, 25, 30), length, thread (none, or M4 to M12 in both ends, 2.5 x d deep)",
    ports: "bottom (-z), top (+z), each with its thread when it has one",
    make(chosen) {
      const d = keyIn({ 8: 1, 10: 1, 12: 1, 16: 1, 20: 1, 25: 1, 30: 1 }, chosen.number("d"), "d");
      const length = long(chosen.number("length"), 3000, "length");
      const thread = chosen.choice("thread", ["none", "M4", "M5", "M6", "M8", "M10", "M12"] as const, "none");
      const inside = thread === "none" ? 0 : threadOf(thread).d;
      if (inside > d * 0.65) throw new Error(`thread ${thread} is too big for a shaft of ${d}`);
      const hole = inside ? { hole: { thread, depth: inside * 2.5 } } : {};
      return { name: `Shaft ${d} h6 x ${length}`, sizes: { d, length, thread, deep: inside * 2.5 }, blocks: [round(d, 0, length)], ports: [down("bottom", 0, hole), up("top", length, hole)], source: "ISO 13012-1 sizes, h6", by: "standard" };
    },
  },
  flange_bushing: {
    about: "Linear ball bushing with a round flange",
    with: "d (8, 10, 12, 16, 20, 25): the shaft",
    ports: "flange (-z, the face that sits on the plate: the bushing goes on through the plate along -z), holes (4 on a circle, out +z: screws go in here), top (+z). Plate hole H7 of the outer diameter.",
    make(chosen) {
      const d = keyIn(BUSHINGS, chosen.number("d"), "d");
      const [outer, length, flange, thick, circle, hole] = BUSHINGS[d];
      return {
        name: `Flanged linear bushing ${d}`,
        sizes: { d, outer, length, flange, thick, circle, hole },
        blocks: [round(flange, 0, thick, d), round(outer, thick - length, 0, d)],
        ports: [down("flange", 0), up("top", thick), up("holes", thick, { circle: { n: 4, d: circle, from: 45 }, hole: { d: hole } })],
        source: `The usual metric size (LMF${d}UU): makers differ a little, check the data sheet`,
        by: "usual",
      };
    },
  },
  rail: {
    about: "Profile guide rail along +x, with its foot at z = 0",
    with: "size (15, 20, 25), length",
    ports: "foot (-z), holes (in a row, out +z, screws go in from the top), run (+z at the foot, in the middle: the carriage's `rail` goes here), start (-x), end (+x)",
    make(chosen) {
      const size = keyIn(RAILS, chosen.number("size"), "size");
      const length = long(chosen.number("length"), 3000, "length");
      const { rw, rh, pitch, hole, head, sink } = RAILS[size];
      const n = Math.max(2, Math.floor((length - 20) / pitch) + 1);
      const step = Math.min(pitch, (length - 20) / (n - 1));
      return {
        name: `Guide rail ${size} x ${length}`,
        sizes: { size, length, rw, rh, pitch: step, n, hole, head, sink },
        blocks: [{ shape: "box", from: [-length / 2, -rw / 2, 0], to: [length / 2, rw / 2, rh] }],
        ports: [down("foot", 0), up("run", 0), up("holes", rh, { grid: { n: [n, 1], pitch: [step, 0] }, hole: { d: hole, head: { d: head, depth: sink } } }), { name: "start", at: [-length / 2, 0, rh / 2], out: "-x" }, { name: "end", at: [length / 2, 0, rh / 2], out: "+x" }],
        source: "HIWIN HG series, catalogue GW-11 (2023/02), pages 36 and 39. Other makers' rails and blocks differ by up to 5 mm in length and 0.5 mm in height",
        maker: "HIWIN", by: "maker",
      };
    },
  },
  rail_carriage: {
    about: "Carriage of the profile rail: it slides along the rail's x",
    with: "size: the same as its rail",
    ports: "rail (-z at the rail's foot, on the rail's `run`), top (+z), top_holes (4 threads)",
    make(chosen) {
      const size = keyIn(RAILS, chosen.number("size"), "size");
      const { rw, rh, w, l, h, grid, thread, deep } = RAILS[size];
      const low = h - rh > 8 ? 4 : 3;
      return {
        name: `Guide carriage ${size}`,
        sizes: { size, rw, rh, w, l, h, gridX: grid[0], gridY: grid[1], thread, deep, low },
        blocks: [{ shape: "box", from: [-l / 2, -w / 2, low], to: [l / 2, w / 2, h] }],
        ports: [down("rail", 0), up("top", h), up("top_holes", h, { grid: { n: [2, 2], pitch: [grid[0], grid[1]] }, hole: { thread, depth: deep } })],
        source: "HIWIN HG series, catalogue GW-11 (2023/02), pages 36 and 39. Other makers' rails and blocks differ by up to 5 mm in length and 0.5 mm in height",
        maker: "HIWIN", by: "maker",
      };
    },
  },
  profile,
  slot_nut: slotNut,
  gusset,
  interior_bracket: interiorBracket,
  profile_fastener: profileFastener,
  hammer_bolt: hammerBolt,
  angle_bracket: angleBracket,
  end_cap: endCap,
  foot: {
    about: "Levelling foot with a threaded spindle that goes up into the part over it",
    with: "thread (M8, M10, M12), high (from the floor to the part, 25 to 80)",
    ports: "floor (-z at 0), top (+z: the part over it sits here, and needs a threaded hole)",
    make(chosen) {
      const thread = chosen.choice("thread", ["M8", "M10", "M12"] as const);
      const high = long(chosen.number("high"), 80, "high");
      if (high < 25) throw new Error("high must be 25 or more");
      const { d, nut, nutHigh } = THREADS[thread];
      const plate = d * 4;
      return { name: `Levelling foot ${thread}`, sizes: { thread, d, high, plate, nut, nutHigh, up: d * 1.5 }, blocks: [round(plate, 0, 12), round(d, 12, high + d * 1.5)], ports: [down("floor", 0), up("top", high)], source: "A usual shape of our own: no standard", by: "usual" };
    },
  },
  sensor: {
    about: "Inductive sensor with a threaded body",
    with: "thread (M8, M12), length (30 to 70)",
    ports: "face (+z, its sensing face), back (-z, the cable's end)",
    make(chosen) {
      const thread = chosen.choice("thread", ["M8", "M12"] as const);
      const length = long(chosen.number("length"), 70, "length");
      const { d } = THREADS[thread];
      return { name: `Inductive sensor ${thread}`, sizes: { thread, d, length }, blocks: [round(d, -length, 0)], ports: [up("face", 0), down("back", -length)], source: "IEC 60947-5-2 body, usual length", by: "standard" };
    },
  },
  guided_cylinder_body: guidedBody,
  guided_cylinder_plate: guidedPlate,
  stopper_cylinder_body: stopperBody,
  stopper_cylinder_head: stopperHead,
  rotary_drive_body: rotaryBody,
  rotary_drive_flange: rotaryFlange,
  air_fitting: airFitting,
} satisfies Record<string, StockItem>;

const LIST: Record<string, StockItem> = STOCK;
/** What a kind's second part is called after the first: they are of no use apart. */
export const SECOND: Record<string, string> = { cylinder_body: "cylinder_rod", compact_cylinder_body: "compact_cylinder_rod", guided_cylinder_body: "guided_cylinder_plate", stopper_cylinder_body: "stopper_cylinder_head", rail: "rail_carriage", rotary_drive_body: "rotary_drive_flange" };
const SECONDS = new Set(Object.values(SECOND));

/** The kinds of parts there are, a line each, as Kinora first sees them. */
export const stockKinds = (wanted: (item: string) => boolean): string =>
  Object.entries(LIST)
    .filter(([item]) => wanted(item) && !SECONDS.has(item))
    .map(([item, { about }]) => `${[item, SECOND[item]].filter(Boolean).join(" + ")}: ${about.split(". ")[0]!.replace(", standing body", "")}`)
    .join("\n");

/** All there is to say of a kind before its sizes are chosen, with the part that goes with it. Empty when it is not on the list. */
export const stockWords = (item: string): string =>
  [item, SECOND[item], Object.keys(SECOND).find((first) => SECOND[first] === item)]
    .flatMap((name) => (name && Object.hasOwn(LIST, name) ? [`${name}: ${LIST[name]!.about}.\n  with: ${LIST[name]!.with}\n  ports: ${LIST[name]!.ports}`] : []))
    .join("\n");

/** One part of the list. Throws in words when it isn't there or a choice doesn't fit. */
export function stockPart(item: string, chosen: Record<string, number | string>): StockPart {
  const found = Object.hasOwn(LIST, item) ? LIST[item] : undefined;
  if (!found) throw new Error(`"${item}" is not on the list of standard parts: ${Object.keys(STOCK).join(", ")}`);
  return found.make({
    has: (name) => chosen[name] !== undefined,
    number(name) {
      const value = Number(chosen[name]);
      if (chosen[name] === undefined || !Number.isFinite(value)) throw new Error(`${item} needs "${name}" (${found.with})`);
      return Number(value.toFixed(3));
    },
    text(name) {
      if (chosen[name] === undefined) throw new Error(`${item} needs "${name}" (${found.with})`);
      return String(chosen[name]);
    },
    choice(name, from, usual) {
      const value = String(chosen[name] ?? usual ?? "");
      const same = from.find((one) => one === value);
      if (!same) throw new Error(`${item} needs "${name}" as one of ${from.join(", ")}`);
      return same;
    },
  });
}
