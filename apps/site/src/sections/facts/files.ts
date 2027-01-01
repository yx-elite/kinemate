import { $, $$ } from "../../shared/dom.ts";
import { calm } from "../../shared/window.ts";
import { choice } from "./choice.ts";
import { clayMachines } from "./clay.ts";
import type { MakeFact } from "./facts.ts";

/** How long the movement of each machine is, with the change before it, and how long it then stands, in ms. */
const MOVES = [5700, 4100, 3750],
  STANDS = 1500;

/** Three files, three machines. A click brings the machine of that file, and it makes its one movement. */
export const files: MakeFact = (stage) => {
  const group = $(".fact-files", stage),
    names = $$("button", group).map(({ dataset }) => dataset.machine!),
    machines = clayMachines($(".fact-machines", stage), names);
  let turn = 0,
    first = true;
  async function bring(i: number) {
    const mine = ++turn;
    await machines.to(i);
    if (mine === turn && !calm) void machines.play();
  }
  const file = choice(group, { hears: (i) => void bring(i) });
  return {
    plays: () => {
      if (first) void bring(0);
      else file.next();
      first = false;
      return MOVES[file.now()] + STANDS;
    },
    sees: (on) => {
      if (on) return;
      turn++;
      machines.rest();
    },
  };
};
