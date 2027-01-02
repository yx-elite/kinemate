import type { AxisName, PlanBlock, PlanPort } from "@kinemate/schema";
import { rulingOf, screwOf, type Thread, THREAD_NAMES, THREAD_ROWS } from "./catalogue.ts";
import type { Teeth } from "./teeth.ts";

/** The sizes of a standard part: most are one number, a few a list of places. */
export type StockSizes = Record<string, number | string | object>;
/**
 * How far a bought part's sizes can be trusted. `maker`: read in the maker's own sheet. `standard`: every maker keeps to them. `usual`: most
 * makers' are like this, so they are compared before one buys. `outline`: a guess of our own that only keeps the room free.
 */
export type SizedBy = "maker" | "standard" | "usual" | "outline";
/** What a standard part is, once its sizes are chosen: its blocks and ports in its own frame, and where its sizes come from. */
export type StockPart = {
  /** Its name on lists, such as "Socket head screw M6 x 20". */
  name: string;
  /** Every size the program that draws it needs, and `code`, what you order it by. */
  sizes: StockSizes;
  blocks: PlanBlock[];
  ports: PlanPort[];
  /** Where air goes in and out of a drive. */
  air?: AirPorts;
  /** A ball nut's thread, for the screw that runs in it. */
  thread?: Teeth;
  /** What it is made of, when the maker says so. */
  material?: string;
  /** Where the sizes come from, and which of them are only usual. */
  source: string;
  /** Whose part it is, when a maker's sheet says its sizes. */
  maker?: string;
  by: SizedBy;
};
/** A connection for air: where a fitting's seal lies, which way it looks, and which way a tube had best go from there. */
export type AirPort = { name: string; at: [number, number, number]; out: AxisName; away: AxisName };
/** The air connections of a drive, with their thread and the fitting one usually puts in. */
export type AirPorts = { thread: string; usual: "flow_control" | "elbow"; ports: AirPort[] };
export type With = { number(name: string, most?: number): number; text(name: string): string; /** `usual` is taken when nothing was chosen. */ choice<T extends string>(name: string, from: readonly T[], usual?: T): T; has(name: string): boolean };
export type StockItem = { about: string; with: string; ports: string; make(chosen: With): StockPart };

export const round = (d: number, from: number, to: number, bore?: number): PlanBlock => ({ shape: "round", at: [0, 0, Math.min(from, to)], axis: "+z", length: Math.abs(to - from), d, ...(bore && { bore }) });
export const box = (w: number, d: number, from: number, to: number): PlanBlock => ({ shape: "box", from: [-w / 2, -d / 2, from], to: [w / 2, d / 2, to] });
export const up = (name: string, z: number, more: Partial<PlanPort> = {}): PlanPort => ({ name, at: [0, 0, z], out: "+z", ...more });
export const down = (name: string, z: number, more: Partial<PlanPort> = {}): PlanPort => ({ name, at: [0, 0, z], out: "-z", ...more });
export const square = (pitch: number) => ({ grid: { n: [2, 2] as [number, number], pitch: [pitch, pitch] as [number, number] } });

/** Coarse threads with the head of a socket screw, its key, the nut and the washer for each. */
export const THREADS = Object.fromEntries(
  THREAD_NAMES.map((thread) => {
    const [head, nut, washer] = [screwOf("socket").rows[thread], rulingOf("nut").rows[thread], rulingOf("washer").rows[thread]];
    return [thread, { ...THREAD_ROWS[thread], ...head, nut: nut.width, nutHigh: nut.high, washer: washer.outer, washerHigh: washer.high }];
  }),
) as Record<Thread, Record<"d" | "pitch" | "drill" | "clear" | "head" | "high" | "key" | "nut" | "nutHigh" | "washer" | "washerHigh", number>>;
export { THREAD_NAMES };

/** A thread's diameter and its tapping drill, also for fine ones such as M10x1.25. */
export function threadOf(name: string): { d: number; drill: number } {
  const [, d = "0", pitch] = /^M([\d.]+)(?:x([\d.]+))?$/.exec(name) ?? [];
  const known = pitch ? undefined : THREADS[name as keyof typeof THREADS];
  return known ? { d: known.d, drill: known.drill } : { d: Number(d), drill: Number((Number(d) - Number(pitch ?? 1)).toFixed(2)) };
}

/** Threads of air connections: tapping drill and outer diameter, ISO 228-1 and ISO 261. */
const CONNECTIONS: Record<string, readonly [number, number]> = { M5: [4.2, 5], "G1/8": [8.8, 9.73], "G1/4": [11.8, 13.16], "G3/8": [15.25, 16.66] };
/** How deep the spot face round an air connection is, mm: our own. */
export const SPOT = 0.3;
/** An air connection, as its drawing needs it: how far from the face, and how far from the middle. Its depth is our own. */
export const portOf = (ee: string, at: number, off: number) => ({ port: ee, portDrill: CONNECTIONS[ee]![0], portD: CONNECTIONS[ee]![1], portDeep: ee === "M5" ? 5 : 9, portAt: at, portOff: off });

export const keyIn = <K extends number>(table: Record<K, unknown>, value: number, what: string): K => {
  if (!(value in table)) throw new Error(`${what} ${value} is not on the list: ${Object.keys(table).join(", ")}`);
  return value as K;
};
export const long = (value: number, most: number, what: string) => {
  if (value <= 0 || value > most) throw new Error(`${what} ${value} must be over 0 and up to ${most}`);
  return value;
};
