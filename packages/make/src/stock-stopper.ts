import { down, keyIn, portOf, SPOT, type StockItem, threadOf, up, type With } from "./stock-shapes.ts";

/**
 * Stopper cylinders with a toggle lever by their bore, mm, under the letters of the maker's sheet: `B1` the square flange, `H4` thick, with
 * through holes `D6` at `B2` and counterbores `D7` x `T1` in both faces, `B7` the barrel, `H3` long under the flange, and `B8` the rib on it
 * that leads the air up. `D1` the rod, `L3` its guide rod. The lever: its pivot `L1` from the axis, `R1` long, two rollers `D2` x `B5`, `B4`
 * apart and `B3` over all. `H2` over the flange's lower face and `L2` beyond the pivot they stand when the load has come to rest, and by
 * `W1` degrees farther out before that. `H7` and `B6` the air connections in the flange, G1/8.
 */
const SHEET = {
  50: { stroke: 30, B1: 93, B2: 73, B3: 43, B4: 20, B5: 8, B6: 17, B7: 64, B8: 7, D1: 32, D2: 20, D6: 9, D7: 14, H2: 118, H3: 91, H4: 17.5, H7: 8.75, L1: 14, L2: 5, L3: 26, R1: 36.3, T1: 5, W1: 25 },
  63: { stroke: 30, B1: 114, B2: 90, B3: 54, B4: 25, B5: 10, B6: 17, B7: 75, B8: 7, D1: 40, D2: 20, D6: 11, D7: 18, H2: 134, H3: 107, H4: 25, H7: 12.5, L1: 29, L2: 6, L3: 34, R1: 44.4, T1: 6, W1: 20 },
  80: { stroke: 40, B1: 138, B2: 110, B3: 63, B4: 30, B5: 12, B6: 17, B7: 95, B8: 7, D1: 50, D2: 25, D6: 13, D7: 20, H2: 159, H3: 151, H4: 19, H7: 9.5, L1: 36, L2: 8, L3: 42, R1: 55.5, T1: 6, W1: 22 },
} as const;

function stopperOf(chosen: With) {
  const bore = keyIn(SHEET, chosen.number("bore"), "bore");
  const row = SHEET[bore];
  return { bore, row, code: `DFST-${bore}-${row.stroke}-D-Y4-A`, shared: { bore, stroke: row.stroke, rod: row.D1, guide: row.L3, flangeHigh: row.H4 }, source: "Festo data sheet DFST, 2018/04, page 12. Drawn by us: the form of the head, the lever and the barrel" };
}

export const stopperBody: StockItem = {
  about: "Stopper cylinder with a damped toggle lever, for carriers and pallets on a running conveyor, standing body. What moves is a part of its own: stopper_cylinder_head. It always stands upright. Kinemate doesn't check how heavy a load it may stop at which speed: say so in `notes`, with pages 7 to 11 of the sheet",
  with: "bore (50, 63, 80), which have a stroke of 30, 30, 40",
  ports: "mount (-z: the lower face of its flange, which sits on a plate. Its barrel goes 91, 107, 151 mm down through the plate, which needs a window 2 mm wider than the barrel: 64, 75, 95 mm square, and 7 more at +x), mount_holes (+z: 4 through holes in the flange, for M8, M10, M12 with the heads on top), rod (+z: the head's `seat` goes here)",
  make(chosen) {
    const { bore, row, code, shared, source } = stopperOf(chosen);
    const [flange, barrel] = [row.B1 / 2, row.B7 / 2];
    return {
      name: `Stopper cylinder ${bore} x ${row.stroke}`,
      sizes: { ...shared, w: row.B1, holes: row.B2 / 2, hole: row.D6, sink: { d: row.D7, depth: row.T1 }, barrel: row.B7, rib: row.B8, long: row.H3, ...portOf("G1/8", row.H7, row.B6 / 2), code },
      // It must be up again before the next load comes, so nothing slows it down.
      air: { thread: "G1/8", usual: "elbow", ports: ([["left", -1], ["right", 1]] as const).map(([name, side]) => ({ name, at: [flange - SPOT, side * (row.B6 / 2), row.H7], out: "+x", away: side < 0 ? "-y" : "+y" })) },
      blocks: [
        { shape: "box", from: [-flange, -flange, 0], to: [flange, flange, row.H4] },
        { shape: "box", from: [-barrel, -barrel, -row.H3], to: [barrel, barrel, 0] },
        { shape: "box", from: [barrel, -row.B6, -row.H3], to: [barrel + row.B8, row.B6, 0] },
      ],
      ports: [down("mount", 0), up("mount_holes", row.H4, { grid: { n: [2, 2], pitch: [row.B2, row.B2] }, hole: { d: row.D6, head: { d: row.D7, depth: row.T1 } } }), up("rod", row.H4)],
      source,
      maker: "Festo",
      by: "maker",
    };
  },
};

export const stopperHead: StockItem = {
  about: "What moves of stopper_cylinder_body, drawn raised, as it waits for a load: rod, guide rod and the lever with its rollers. Its joint goes down, from minus the stroke to 0",
  with: "bore: the same as the body",
  ports: "seat (-z, on the body's `rod`), stop (+x: where the load has come to rest against the rollers. It comes along -x, with its lower edge under the rollers' middle)",
  make(chosen) {
    const { bore, row, shared, source } = stopperOf(chosen);
    // Heights from the top of the flange, where the rod comes out.
    const rest = Math.asin(row.L2 / row.R1);
    const pivot = Number((row.H2 - row.H4 - row.R1 * Math.cos(rest)).toFixed(2));
    const reach = [row.L1 + row.L2, row.H2 - row.H4] as const;
    return {
      name: `Head of stopper cylinder ${bore}`,
      sizes: { ...shared, long: row.H3, head: row.stroke + 2, pivotX: row.L1, pivot, arm: row.R1, leans: Number(((rest * 180) / Math.PI).toFixed(2)), roller: row.D2, rollerWide: row.B5, between: row.B4, wide: row.B3 },
      blocks: [
        { shape: "round", at: [0, 0, 0], axis: "+z", length: row.stroke + 2, d: row.D1 },
        { shape: "box", from: [-row.L3 - 7, -row.B3 / 2, row.stroke + 2], to: [reach[0], row.B3 / 2, pivot] },
        { shape: "box", from: [0, -row.B4 / 2, pivot - 1], to: [reach[0], row.B4 / 2, reach[1]] },
        { shape: "round", at: [reach[0], -row.B3 / 2, reach[1]], axis: "+y", length: row.B3, d: row.D2 },
      ],
      ports: [down("seat", 0), { name: "stop", at: [reach[0] + row.D2 / 2, 0, reach[1]], out: "+x" }],
      source,
      maker: "Festo",
      by: "maker",
    };
  },
};
