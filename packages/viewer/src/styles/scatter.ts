/** Number `at` of a row of numbers from 0 to 1 that fill it evenly, however many you take (Van der Corput). */
export function scattered(at: number, base: number) {
  let result = 0;
  let share = 1 / base;
  for (let rest = at; rest > 0; rest = Math.floor(rest / base)) {
    result += (rest % base) * share;
    share /= base;
  }
  return result;
}

/** Point number `at` of a round opening of radius 1, even over it. */
export function inDisc(at: number, a: number, b: number): [number, number] {
  const out = Math.sqrt(scattered(at, a));
  const turn = scattered(at, b) * Math.PI * 2;
  return [out * Math.cos(turn), out * Math.sin(turn)];
}
