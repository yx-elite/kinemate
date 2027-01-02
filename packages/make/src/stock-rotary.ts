import type { PlanPort } from "@kinemate/schema";
import { box, down, keyIn, portOf, round, SPOT, square, type StockItem, type StockPart, threadOf, up, type With } from "./stock-shapes.ts";

/**
 * Semi-rotary drives with a flange by their size, mm, under the letters of the maker's sheet: `L1` the housing with a cover `L3` thick at each
 * end, `B1` x `H5` the housing and `B2` the covers, `H1` up to where the flange starts and `H2` its face, `D2` the flange and `D3` the ring on
 * it that carries the load, `H4` higher. In the ring: `D4` x `T9` the centring, `D5` the hole through it all, 4 threads `D7`, `T1` deep, on
 * the circle `D1`, with centring `D6` x `T2`, and two more `D25` x `T11` at 45 degrees. In the housing: `D10` the two mounting threads, `T8`
 * deep from both faces and `L7` apart, with centring `D8` x `T5`, and the counterbore `D9` x `T3` from the top. `D11` x `T7` (`L8` x `L10`)
 * and `D12` x `T6` (`L12` x `L11`) for what is built on. `D13` the shock absorbers, `L6` apart, which stand out by `L4`. `EE` the air
 * connections, `L14` apart and `L15` high. `nm` the theoretical torque at 6 bar, and `kgcm2` what it may turn from end to end (page 24).
 */
const SHEET = {
  25: {
    ...{ L1: 110, L3: 11, B1: 73.2, B2: 71.5, H1: 41.4, H2: 44.7, H4: 0.5, H5: 41, D1: 26, D2: 63, D3: 38.25, D4: 15, T9: 3.1, D5: 10.5, D6: 9, T2: 2.1, D7: "M5", T1: 6.6, D25: "M5", T11: 5.5 },
    ...{ D8: 12, T5: 2.6, D9: 10, T3: 5.7, D10: "M6", T8: 18, L7: 80, D11: 9, T7: 2.1, L8: 98, L10: 33, D12: "M4", T6: 7, L12: 98, L11: 14, D13: 16, L6: 32.25, L4: 63, EE: "M5", L14: 20, L15: 20.5, nm: 5.1, kgcm2: 1500 },
  },
  35: {
    ...{ L1: 148, L3: 15, B1: 106, B2: 104, H1: 63, H2: 67, H4: 1, H5: 62.2, D1: 45, D2: 91, D3: 59.9, D4: 25, T9: 3.5, D5: 10.5, D6: 9, T2: 2.1, D7: "M6", T1: 8, D25: "M6", T11: 8 },
    ...{ D8: 15, T5: 3.1, D9: 11, T3: 6.5, D10: "M8", T8: 22.6, L7: 120, D11: 9, T7: 2.1, L8: 130, L10: 26, D12: "M6", T6: 8.5, L12: 105, L11: 44, D13: 26, L6: 49.6, L4: 97.5, EE: "G1/8", L14: 42, L15: 31.1, nm: 15.8, kgcm2: 15000 },
  },
  50: {
    ...{ L1: 262, L3: 20, B1: 132, B2: 129.9, H1: 78, H2: 83, H4: 1, H5: 77.2, D1: 54, D2: 110, D3: 73, D4: 25, T9: 3.5, D5: 21, D6: 12, T2: 2.6, D7: "M8", T1: 10.6, D25: "M8", T11: 10 },
    ...{ D8: 15, T5: 3.1, D9: 14, T3: 8.6, D10: "M10", T8: 30, L7: 160, D11: 15, T7: 3.1, L8: 160, L10: 34, D12: "M8", T6: 10.5, L12: 132, L11: 54, D13: 30, L6: 64, L4: 126, EE: "G1/4", L14: 50, L15: 39, nm: 53, kgcm2: 40000 },
  },
} as const;

/** The outline there was before the sheet. Plans that name it by its torque keep it. */
const OUTLINE = {
  5: { w: 60, d: 60, h: 70, flange: 44, out: 10, circle: 32, thread: "M5", spigot: 20, base: 44, baseThread: "M5" },
  15: { w: 80, d: 80, h: 90, flange: 60, out: 12, circle: 44, thread: "M6", spigot: 28, base: 60, baseThread: "M6" },
  40: { w: 110, d: 110, h: 115, flange: 84, out: 14, circle: 62, thread: "M8", spigot: 40, base: 86, baseThread: "M8" },
} as const;
const OLD = { source: "An outline of our own, a guess. Choose a real drive, by `size`, or from a maker's sheet", by: "outline" } as const;
const isOld = (chosen: With) => chosen.has("torque") && !chosen.has("size");

function outlineBody(chosen: With): StockPart {
  const torque = keyIn(OUTLINE, chosen.number("torque"), "torque");
  const { w, d, h, base, baseThread, flange } = OUTLINE[torque];
  const deep = threadOf(baseThread).d * 2;
  return { name: `Rotary drive ${torque} Nm`, sizes: { torque, w, d, h, base, baseThread, deep, flange }, blocks: [box(w, d, 0, h)], ports: [down("base", 0), down("base_holes", 0, { ...square(base), hole: { thread: baseThread, depth: deep } }), up("flange", h)], ...OLD };
}
function outlineFlange(chosen: With): StockPart {
  const torque = keyIn(OUTLINE, chosen.number("torque"), "torque");
  const { flange, out, circle, thread, spigot } = OUTLINE[torque];
  const deep = Math.min(out - 2, threadOf(thread).d * 2);
  return {
    name: `Flange of rotary drive ${torque} Nm`,
    sizes: { torque, flange, out, circle, thread, spigot, deep, spigotHigh: 3 },
    blocks: [round(flange, 0, out), round(spigot, out, out + 3)],
    ports: [down("seat", 0), up("face", out, { fit: { d: spigot, zone: "h7", why: "Centres what is screwed on" } }), up("holes", out, { circle: { n: 4, d: circle, from: 45 }, hole: { thread, depth: deep } })],
    ...OLD,
  };
}

function rotaryOf(chosen: With) {
  const size = keyIn(SHEET, chosen.number("size"), "size");
  const row = SHEET[size];
  // The ring goes on below the flange, far enough for the threads in it.
  return { size, row, hub: Math.ceil(row.T1 + 4 - (row.H2 - row.H1)), code: `DRRD-${size}-180-FH-Y9A`, source: "Festo data sheet DRRD, 2023/11, page 47; torque and load: page 24. Drawn by us: the form of the housing and its covers" };
}
const drilled = (name: string, d: number, deep: number) => ({ drill: threadOf(name).drill, d, deep });
const grid = (x: number, y: number): [number, number][] => [-1, 1].flatMap((a) => [-1, 1].map((b): [number, number] => [(a * x) / 2, (b * y) / 2]));
const WITH = `size (${Object.entries(SHEET).map(([size, { nm }]) => `${size}: ${nm} Nm`).join(", ")}; at 6 bar, so count with half of it)`;

export const rotaryBody: StockItem = {
  about: "Air rotary drive with a flange, for turns of up to 180 degrees (200 at most), standing body. What turns is a part of its own: rotary_drive_flange",
  with: WITH,
  ports: "base (-z), base_holes (2 threads in it, on the x axis), flange (+z: the flange's `seat` goes here), top (+z: its housing beside the flange). Long along x: 132, 178, 302 mm by size; wide along y: 73, 106, 132; its two shock absorbers stand 63, 98, 126 mm out at +x",
  make(chosen) {
    if (isOld(chosen)) return outlineBody(chosen);
    const { size, row, hub, code, source } = rotaryOf(chosen);
    const { L1, L3, B1, H1, H5, L4, L6, D13 } = row;
    const half = L1 / 2 + L3;
    return {
      name: `Rotary drive ${size}, ${row.nm} Nm`,
      sizes: {
        ...{ size, long: L1, cover: L3, w: B1, coverW: row.B2, h: H1, housing: H5, ring: row.D3, flange: row.D2, hub, through: row.D5, torque: row.nm, inertia: row.kgcm2 },
        ...{ mountX: row.L7 / 2, mount: drilled(row.D10, row.D8, row.T5), mountDeep: row.T8, sink: { d: row.D9, depth: row.T3 } },
        ...{ pins: grid(row.L8, row.L10), pin: { d: row.D11, depth: row.T7 }, extra: grid(row.L12, row.L11), extraHole: { d: threadOf(row.D12).drill, depth: row.T6 } },
        ...{ absorber: D13, absorbers: L6 / 2, absorberOut: L4, ...portOf(row.EE, row.L15, row.L14 / 2), code },
      },
      air: { thread: row.EE, usual: "flow_control", ports: ([["left", -1], ["right", 1]] as const).map(([name, side]) => ({ name, at: [-half + SPOT, side * (row.L14 / 2), row.L15], out: "-x", away: side < 0 ? "-y" : "+y" })) },
      blocks: [{ shape: "box", from: [-half, -B1 / 2, 0], to: [half, B1 / 2, H5] }, round(row.D2, H5 - 1, H1), ...[-1, 1].map((side) => ({ shape: "round" as const, at: [half, (side * L6) / 2, H1 / 2] as [number, number, number], axis: "+x" as const, length: L4, d: D13 }))],
      ports: [down("base", 0), down("base_holes", 0, { spots: [[-row.L7 / 2, 0], [row.L7 / 2, 0]], hole: { thread: row.D10, depth: row.T8, head: { d: row.D8, depth: row.T5 } } }), up("flange", H1), up("top", H5)],
      source,
      maker: "Festo",
      by: "maker",
    };
  },
};

export const rotaryFlange: StockItem = {
  about: "The turning flange of rotary_drive_body. Kinemate checks what it turns against its torque and the inertia it may stop",
  with: "size: the same as the body",
  ports: "seat (-z, on the body's `flange`), face (+z, a ring of 38, 60, 73 mm by size), holes (4 threads on a circle, first on the x axis), centre (+z: a bore H7 in the face, 15, 25, 25 mm wide and 3 deep: a round boss h7 of the part on it goes in)",
  make(chosen) {
    if (isOld(chosen)) return outlineFlange(chosen);
    const { size, row, hub, source } = rotaryOf(chosen);
    const face = Number((row.H2 - row.H1).toFixed(2));
    const centre: Partial<PlanPort> = { hole: { d: row.D4, depth: row.T9 }, fit: { d: row.D4, zone: "H7", why: "Centres what is screwed on" } };
    return {
      name: `Flange of rotary drive ${size}`,
      sizes: { size, flange: row.D2, ring: row.D3, out: face, step: row.H4, hub, circle: row.D1, hole: drilled(row.D7, row.D6, row.T2), deep: row.T1, more: { drill: threadOf(row.D25).drill, deep: row.T11 }, centre: { d: row.D4, depth: row.T9 }, through: row.D5, torque: row.nm, inertia: row.kgcm2 },
      blocks: [round(row.D2, 0, face - row.H4, row.D5), round(row.D3, 0, face, row.D5)],
      ports: [down("seat", 0), up("face", face), up("holes", face, { circle: { n: 4, d: row.D1, from: 0 }, hole: { thread: row.D7, depth: row.T1, head: { d: row.D6, depth: row.T2 } } }), up("centre", face, centre)],
      source,
      maker: "Festo",
      by: "maker",
    };
  },
};
