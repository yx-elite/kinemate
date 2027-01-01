import { $$ } from "../dom.ts";
import { drifts } from "../drift.ts";
import { moves } from "../scroll/moves.ts";

/** Moves each <BigNumber> against its section. In a place that moves by itself, such as a scene's stage, its ways take that back first. */
export function startNumbers() {
  for (const number of $$(".number")) {
    // Its layer goes with the mouse, and not over a ground, which would go with it.
    const lay = number.parentElement!;
    if (!lay.matches(".number-over")) drifts(lay, -16, -10);
    const [comes, goes] = number.dataset.ways!.split(",").map(Number);
    moves(number, number.closest("section")!, comes, goes);
  }
}
