import { type Cycle, CYCLE_NAME_MAX, saidCycle } from "@kinemate/schema";
import { t, told } from "@kinemate/words";

/** What a cycle is called on screen: its name, or its number while nobody named it. `at` is its place in the list. */
export const cycleName = (cycle: Pick<Cycle, "name">, at: number): string => told(saidCycle(cycle, at));

/** What `nameOf` gives for the first number from `number` on that none of `cycles` has as its name yet. */
function freeName(cycles: readonly Cycle[], number: number, nameOf: (number: number) => string): string {
  const taken = new Set(cycles.map(cycleName));
  while (taken.has(nameOf(number))) number++;
  return nameOf(number);
}

/** The name of a new cycle, such as "Cycle 2" for the second one. */
export const newCycleName = (cycles: readonly Cycle[]) => freeName(cycles, cycles.length + 1, (number) => t("motion.cycleNumber", { number }));

/** The name of a copy of the cycle at `at`: "Reject 2" of "Reject". */
export function copyCycleName(cycles: readonly Cycle[], at: number): string {
  const base = cycleName(cycles[at]!, at).replace(/ \d{1,2}$/, "").slice(0, CYCLE_NAME_MAX - 3).trim();
  return freeName(cycles, 2, (number) => `${base} ${number}`);
}
