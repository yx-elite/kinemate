import type { PlanPort } from "@kinemate/schema";
import { down, keyIn, portOf, SPOT, type StockItem, threadOf, up, type With } from "./stock-shapes.ts";

/**
 * Guided cylinders with a plain bearing guide by their bore, mm, under the letters of the maker's sheet: `B1` x `H1` the body, `B2` x `H2`
 * the front plate, `H4` the axis over the mounting face, `B12` and `D7` the two guide rods, `L4` from the body to the plate's face and `L3`
 * the plate, `D1` the mounting threads, `T1` deep, `B8` apart and `L8` from the front, with centring `D3` x `T3`, and the counterbore `D2` x
 * `T2` at their other end, `D4` x `T4` the threads in the rear (`B6` x `H6`, `H5` over the mounting face) and in the narrow sides, `D8` x
 * `T6` their centring (`B14` apart and `H7` high), `D6` the threads in the plate (`B10` x `H9`, `H8` over the mounting face) with centring `D5`
 * x `T5`, and the air connections `EE`: `L5` from the front, `L6` from the rear, `B3` from the side. `rod` follows from the two forces on page 10.
 * `L2` is the body without its stroke.
 *
 * `strokes`: how far the guide rods stand out at the rear (`L7`), the second and third row of mounting holes (`L9`, `L11`; 0: none), the most
 * that may weigh on the plate with its middle 50 mm before it (N, page 12), and the most that may turn it about its axis (Nm, page 13).
 *
 * `bends`: up to which stroke, and Nm that may tilt the plate where it goes up and down. Read from the curves on pages 16 and 17 at 200 mm, rounded down.
 */
const SHEET = {
  20: {
    ...{ rod: 10, B1: 83, H1: 36, B2: 81, H2: 34, H4: 17, B12: 58, D7: 14, L3: 12, L4: 14, L2: 41, D1: "M6", T1: 12, D2: 9, T2: 5.7, D3: 9, T3: 2.1, B8: 30, L8: 26, D4: "M5", T4: 10, B6: 70, H5: 4.5, H6: 27 },
    ...{ D8: 7, T6: 1.6, B14: 31, H7: 18, D6: "M5", D5: 9, T5: 2.1, B10: 30, H8: 7, H9: 20, EE: "M5", L5: 14, L6: 10.5, B3: 53.6 },
    strokes: { 20: [0, 0, 0, 30, 1.61], 25: [0, 20, 0, 28, 1.47], 30: [0, 20, 0, 27, 1.36], 40: [26, 20, 0, 110, 4.21], 50: [26, 40, 0, 103, 3.85], 80: [26, 40, 0, 86, 3.04], 100: [26, 40, 80, 77, 2.66] },
    bends: [[30, 1.4], [100, 9.5]],
  },
  25: {
    ...{ rod: 10, B1: 95, H1: 44, B2: 93, H2: 42, H4: 19, B12: 68, D7: 16, L3: 12, L4: 14, L2: 45.6, D1: "M6", T1: 14, D2: 9, T2: 5.7, D3: 9, T3: 2.1, B8: 35, L8: 26, D4: "M6", T4: 12, B6: 64, H5: 4.5, H6: 35 },
    ...{ D8: 7, T6: 1.6, B14: 37, H7: 22, D6: "M6", D5: 9, T5: 2.1, B10: 40, H8: 12, H9: 20, EE: "G1/8", L5: 17.5, L6: 9.5, B3: 70 },
    strokes: { 20: [13.4, 0, 0, 121, 6.27], 25: [13.4, 20, 0, 116, 5.9], 30: [13.4, 20, 0, 112, 5.57], 40: [23.4, 20, 0, 123, 5.76], 50: [23.4, 40, 0, 115, 5.26], 80: [23.4, 40, 0, 96, 4.17], 100: [23.4, 40, 80, 86, 3.64] },
    bends: [[30, 5], [100, 11.2]],
  },
  32: {
    ...{ rod: 12, B1: 110, H1: 49, B2: 108, H2: 47, H4: 22, B12: 78, D7: 20, L3: 14, L4: 16, L2: 48, D1: "M8", T1: 15, D2: 11, T2: 6.8, D3: 12, T3: 2.6, B8: 43, L8: 29, D4: "M6", T4: 12, B6: 70, H5: 6, H6: 37 },
    ...{ D8: 9, T6: 2.1, B14: 45, H7: 24.5, D6: "M6", D5: 9, T5: 2.1, B10: 40, H8: 8.5, H9: 30, EE: "G1/8", L5: 17, L6: 12, B3: 81 },
    strokes: { 20: [17, 0, 0, 188, 10.66], 25: [17, 20, 0, 180, 10.06], 30: [17, 20, 0, 173, 9.53], 40: [17, 20, 0, 161, 8.6], 50: [17, 40, 0, 150, 7.83], 80: [35, 40, 0, 166, 8.01], 100: [35, 40, 80, 150, 7.08], 125: [55, 40, 80, 168, 7.65], 160: [55, 40, 120, 146, 6.54], 200: [55, 40, 160, 127, 5.57] },
    bends: [[50, 21], [100, 22.3], [200, 32.5]],
  },
  40: {
    ...{ rod: 12, B1: 120, H1: 54, B2: 118, H2: 52, H4: 24, B12: 88, D7: 20, L3: 14, L4: 16, L2: 51, D1: "M8", T1: 15, D2: 11, T2: 6.8, D3: 12, T3: 2.6, B8: 51, L8: 29, D4: "M8", T4: 16, B6: 90, H5: 6, H6: 42 },
    ...{ D8: 9, T6: 2.1, B14: 55, H7: 27, D6: "M6", D5: 9, T5: 2.1, B10: 50, H8: 10, H9: 30, EE: "G1/8", L5: 17.8, L6: 13.1, B3: 94 },
    strokes: { 25: [14, 20, 0, 180, 11.3], 50: [14, 40, 0, 150, 8.78], 80: [32, 40, 0, 166, 8.98], 100: [32, 40, 80, 150, 7.94], 125: [52, 40, 80, 168, 8.57], 160: [52, 40, 120, 146, 7.32], 200: [52, 40, 160, 127, 6.23] },
    bends: [[50, 21], [100, 22.3], [200, 32.5]],
  },
  50: {
    ...{ rod: 16, B1: 148, H1: 64, B2: 146, H2: 62, H4: 29.5, B12: 110, D7: 25, L3: 16, L4: 18, L2: 52, D1: "M8", T1: 15, D2: 11, T2: 6.8, D3: 12, T3: 2.6, B8: 64, L8: 32, D4: "M8", T4: 16, B6: 110, H5: 7, H6: 50 },
    ...{ D8: 12, T6: 2.6, B14: 68, H7: 32, D6: "M8", D5: 12, T5: 2.6, B10: 60, H8: 12, H9: 40, EE: "G1/4", L5: 17.8, L6: 14.2, B3: 116.5 },
    strokes: { 25: [23, 20, 0, 257, 19.4], 50: [23, 40, 0, 216, 15.44], 80: [44, 40, 0, 234, 15.6], 100: [44, 40, 80, 212, 13.89], 125: [64, 40, 80, 229, 14.47], 160: [64, 40, 120, 200, 12.43], 200: [64, 40, 160, 174, 10.62] },
    bends: [[50, 35.4], [100, 37.2], [200, 51.3]],
  },
  63: {
    ...{ rod: 16, B1: 162, H1: 78, B2: 160, H2: 76, H4: 32, B12: 125, D7: 25, L3: 16, L4: 18, L2: 58, D1: "M10", T1: 20, D2: 15, T2: 9, D3: 12, T3: 2.6, B8: 80, L8: 32, D4: "M10", T4: 20, B6: 144, H5: 9, H6: 60 },
    ...{ D8: 12, T6: 2.6, B14: 83, H7: 39, D6: "M8", D5: 12, T5: 2.6, B10: 80, H8: 19, H9: 40, EE: "G1/4", L5: 18.5, L6: 14.8, B3: 139 },
    strokes: { 25: [17, 20, 0, 257, 21.81], 50: [17, 40, 0, 216, 17.3], 80: [38, 40, 80, 234, 17.48], 100: [38, 40, 80, 212, 15.54], 125: [58, 40, 120, 229, 16.19], 160: [58, 40, 160, 200, 13.87], 200: [58, 40, 200, 174, 11.81] },
    bends: [[50, 35.4], [100, 37.2], [200, 51.3]],
  },
} as const;
type Row = (typeof SHEET)[keyof typeof SHEET];

/** How far before the plate the middle of the load is for the forces above, in mm. */
export const LOAD_AT = 50;
export const GUIDED_BORES = Object.keys(SHEET).map(Number) as (keyof typeof SHEET)[];
/** The strokes a bore comes with. */
const strokesOf = (bore: keyof typeof SHEET): number[] => Object.keys(SHEET[bore].strokes).map(Number);

/** The strokes there are, in words. */
const STROKES = `Only ${strokesOf(20).join(", ")} with bore 20 and 25; ${strokesOf(32).join(", ")} with 32; ${strokesOf(40).join(", ")} from 40 on`;
const WITH = `bore (${GUIDED_BORES.join(", ")}), stroke (${STROKES})`;

/** The one you chose: its row of the sheet, its stroke, and the sizes both of its parts are drawn from. Lengths along its axis from the body's front. */
function guidedOf(chosen: With) {
  const bore = keyIn(SHEET, chosen.number("bore"), "bore");
  const row: Row = SHEET[bore];
  const stroke = chosen.number("stroke");
  if (!(stroke in row.strokes)) throw new Error(`a guided cylinder of bore ${bore} comes with a stroke of ${strokesOf(bore).join(", ")}, not ${stroke}. Take the next longer one: what it moves may stop earlier`);
  const [L7, L9, L11, force, torque] = (row.strokes as unknown as Record<number, readonly [number, number, number, number, number]>)[stroke]!;
  const length = row.L2 + stroke;
  return {
    ...{ bore, stroke, row, L7, length },
    /** The rows of mounting holes, from the front. */
    rows: [row.L8, ...(L9 ? [row.L8 + L9] : []), ...(L11 ? [row.L8 + L11] : [])],
    // Heights in the sheet are over the mounting face. Ours are from the axis.
    high: (z: number) => Number((z - row.H4).toFixed(2)),
    // How wide it is inside is our own where the bore would leave no wall: the sheet doesn't show it.
    shared: { bore, inside: Math.min(bore, 2 * row.H4 - 8), stroke, rod: row.rod, length, g: Math.round(row.L2 / 3), guide: row.D7, guides: row.B12, behind: L7, guideForce: force, guideTorque: torque, guideBend: row.bends.find(([most]) => stroke <= most)![1] },
    source: `Festo data sheet DFM, 2024/10, pages ${bore < 32 ? "30 and 31" : "32 and 33"}; loads: pages 10, 12, 13, 16 and 17. Drawn by us: the switch grooves and the rod, whose thickness follows from the forces of the sheet`,
  };
}

export const guidedBody: StockItem = {
  about: "Guided air cylinder with two guide rods, which takes side load and keeps its plate from turning: for stoppers, pushers and short lifts, standing body. What moves is a part of its own: guided_cylinder_plate",
  with: WITH,
  ports: `front (+z, where the plate comes out), rod (+z: the plate's \`seat\` goes here), mount (-y: its wide mounting face, in the middle of its holes), mount_holes (threads in it: 2, 4 or 6 by stroke), rear (-z), rear_holes (4 threads), rear_rods (-z: the two guide rods stand out here at rest, by 13 to 64 mm but with bore 20 up to stroke 30: a part screwed to the rear needs two holes 2 mm wider than the rods), edge (-x, a narrow side), edge_holes (threads). Width along x, 83 to 162 mm by bore, height along y, 36 to 78`,
  make(chosen) {
    const { bore, stroke, row, L7, length, rows, high, shared, source } = guidedOf(chosen);
    const middle = (rows[0]! + rows.at(-1)!) / 2;
    const face = (name: string, out: PlanPort["out"], at: PlanPort["at"], holes: Partial<PlanPort>, along?: PlanPort["along"]): PlanPort[] => [name, `${name}_holes`].map((one, k) => ({ name: one, at, out, ...(along && { along }), ...(k === 1 && holes) }));
    const across = (pitch: number) => [-pitch / 2, pitch / 2];
    return {
      name: `Guided cylinder ${bore} x ${stroke}`,
      sizes: {
        ...shared,
        ...{ w: row.B1, low: high(0), top: high(row.H1), mountDrill: threadOf(row.D1).drill, sink: { d: row.D2, depth: row.T2 }, centre: { d: row.D3, depth: row.T3 }, mountX: row.B8 / 2, rows },
        ...{ rearDrill: threadOf(row.D4).drill, rearDeep: row.T4, rearX: row.B6 / 2, rearY: [high(row.H5), high(row.H5 + row.H6)], pin: { d: row.D8, depth: row.T6 }, pinX: row.B14 / 2, pinY: high(row.H7) },
        ...{ ...portOf(row.EE, row.L5, row.B3 - row.B1 / 2), portRear: row.L6 },
        code: `DFM-${bore}-${stroke}-P-A-GF`,
      },
      air: { thread: row.EE, usual: "flow_control", ports: ([["front", -row.L5], ["rear", -length + row.L6]] as const).map(([name, z]) => ({ name, at: [row.B3 - row.B1 / 2, high(row.H1) - SPOT, z], out: "+y", away: "-z" })) },
      blocks: [
        { shape: "box", from: [-row.B1 / 2, high(0), -length], to: [row.B1 / 2, high(row.H1), 0] },
        ...(L7 ? across(row.B12).map((x) => ({ shape: "round" as const, at: [x, 0, -length - L7] as [number, number, number], axis: "+z" as const, length: L7, d: row.D7 })) : []),
      ],
      ports: [
        ...[up("front", 0), up("rod", 0)],
        ...face("mount", "-y", [0, high(0), -middle], { spots: rows.flatMap((z) => across(row.B8).map((x) => [x, middle - z] as [number, number])), hole: { thread: row.D1, depth: row.T1, head: { d: row.D3, depth: row.T3 } } }),
        ...face("rear", "-z", [0, high(row.H5 + row.H6 / 2), -length], { grid: { n: [2, 2], pitch: [row.B6, row.H6] }, hole: { thread: row.D4, depth: row.T4 } }),
        down("rear_rods", -length, { spots: across(row.B12).map((x) => [x, 0]) }),
        ...face("edge", "-x", [-row.B1 / 2, high(row.H5 + row.H6 / 2), -middle], { spots: rows.flatMap((z) => across(row.H6).map((y) => [middle - z, y] as [number, number])), hole: { thread: row.D4, depth: row.T4 } }, "+z"),
      ],
      source,
      maker: "Festo",
      by: "maker",
    };
  },
};

export const guidedPlate: StockItem = {
  about: "What moves of guided_cylinder_body, drawn in: its front plate with the two guide rods and the piston rod. Kinemate checks what hangs on it against its guide",
  with: "bore, stroke: the same as the body",
  ports: "seat (-z, on the body's `rod`), face (+z: the plate's front, where the load is screwed on), holes (4 threads in it, right through)",
  make(chosen) {
    const { bore, stroke, row, high, shared, source } = guidedOf(chosen);
    // It stands a little back from the body all round.
    const back = (row.H1 - row.H2) / 2;
    return {
      name: `Front plate of guided cylinder ${bore} x ${stroke}`,
      sizes: { ...shared, w: row.B2, low: high(back), top: high(row.H1 - back), from: row.L4 - row.L3, to: row.L4, drill: threadOf(row.D6).drill, centre: { d: row.D5, depth: row.T5 }, holeX: row.B10 / 2, holeY: [high(row.H8), high(row.H8 + row.H9)] },
      blocks: [{ shape: "box", from: [-row.B2 / 2, high(back), row.L4 - row.L3], to: [row.B2 / 2, high(row.H1 - back), row.L4] }, ...[-row.B12 / 2, 0, row.B12 / 2].map((x) => ({ shape: "round" as const, at: [x, 0, 0] as [number, number, number], axis: "+z" as const, length: row.L4 - row.L3, d: x ? row.D7 : row.rod }))],
      ports: [down("seat", 0), up("face", row.L4), { name: "holes", at: [0, high(row.H8 + row.H9 / 2), row.L4], out: "+z", grid: { n: [2, 2], pitch: [row.B10, row.H9] }, hole: { thread: row.D6, depth: row.L3, head: { d: row.D5, depth: row.T5 } } }],
      source,
      maker: "Festo",
      by: "maker",
    };
  },
};
