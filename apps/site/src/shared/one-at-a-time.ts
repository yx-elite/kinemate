// Only one thing on the page moves at a time: what starts tells all the others to stop.
type Moving = { stop(): void };
const all: Moving[] = [];
/** Adds something that moves by itself. */
export const stopsForOthers = (one: Moving) => {
  all.push(one);
};
export function stopOthers(but?: Moving) {
  for (const one of all) if (one !== but) one.stop();
}
