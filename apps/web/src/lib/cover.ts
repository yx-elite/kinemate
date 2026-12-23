import { coverFamilies, coverMist } from "@kinemate/design";
import { hash } from "./hash";

/** A workspace's cover: four colours and where each one sits. */
type Cover = { colours: string[]; seed: [number, number] };

/** A small seeded random number source, so the same name always gives the same cover. */
function randomFrom(seed: number) {
  let state = seed || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One colour family, its three pastels and the mist in a random order, and a random place for each. */
export function coverOf(id: string): Cover {
  const random = randomFrom(hash(id));
  const families = Object.values(coverFamilies);
  const colours: string[] = [...families[Math.floor(random() * families.length)]];
  for (let i = colours.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [colours[i], colours[j]] = [colours[j], colours[i]];
  }
  colours.splice(Math.floor(random() * 4), 0, coverMist);
  return { colours, seed: [random(), random()] };
}

/** Where colour `i` sits, from 0 to 1 across and up. */
function region([sx, sy]: [number, number], i: number) {
  return {
    x: 0.5 + 0.42 * Math.sin(sx * Math.PI * 2 + i * 1.7),
    y: 0.5 + 0.48 * Math.cos(sy * Math.PI * 2 + i * 2.3),
  };
}

/** The cover as a CSS background: four soft spots of colour. */
export function coverImage(cover: Cover) {
  const spots = cover.colours.map((colour, i) => {
    const { x, y } = region(cover.seed, i);
    return `radial-gradient(circle at ${(x * 100).toFixed(1)}% ${((1 - y) * 100).toFixed(1)}%, ${colour}, transparent 70%)`;
  });
  return `${spots.join(", ")}, linear-gradient(${cover.colours[0]}, ${cover.colours[3]})`;
}
