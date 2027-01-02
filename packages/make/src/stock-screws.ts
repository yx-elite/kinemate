import { LENGTHS, type Ruling, rulingOf, screwOf, type ScrewOf, type Thread } from "./catalogue.ts";
import { down, long, round, type StockItem, type StockPart, THREAD_NAMES, THREADS, up } from "./stock-shapes.ts";

// Screws, nuts and washers. Every number was read in two published tables of its standard, and a second time by someone who didn't see the first.

/** How a head looks and is turned. */
export type Head = "socket" | "button" | "countersunk" | "hexagon";

const KINDS = { socket_screw: "socket", button_screw: "button", countersunk_screw: "countersunk", hexagon_screw: "hexagon", set_screw: "set" } as const;
export type Screw = keyof typeof KINDS;
/** Every screw that holds by a thread, whatever its head. */
export const SCREWS = Object.keys(KINDS) as Screw[];
export const isScrew = (item: string | undefined): item is Screw => SCREWS.includes(item as Screw);
/** The lengths one can buy of a screw. */
export function lengthsOf(item: Screw, thread: Thread): number[] {
  const { ranges, also = [] } = screwOf(KINDS[item]);
  const [least, most] = ranges[thread];
  return [...LENGTHS, ...also].sort((a, b) => a - b).filter((length) => length >= least && length <= most);
}

/**
 * What a kind of head needs. `r` is how far the head itself reaches from its axis, `high` how far it stands over its seat, `key` the radius
 * that stays free round and over it: a hexagon head is turned from the side.
 */
const head = (kind: "socket" | "button") => (thread: Thread) => {
  const { head: wide, high } = (kind === "socket" ? screwOf("socket") : screwOf("button")).rows[thread];
  return { r: wide / 2, high, key: wide / 2 };
};
export const HEADS = {
  socket: { item: "socket_screw", says: "socket", of: head("socket") },
  button: { item: "button_screw", says: "button", of: head("button") },
  countersunk: { item: "countersunk_screw", says: "countersunk", of: (thread: Thread) => ({ r: screwOf("countersunk").rows[thread].sharp / 2, high: 0, key: screwOf("countersunk").rows[thread].sharp / 2 }) },
  // Our own: a spanner's jaw reaches about as far from the axis as the head is wide, and a little more.
  hexagon: {
    item: "hexagon_screw",
    says: "hexagon",
    of(thread: Thread) {
      const { width, high } = screwOf("hexagon").rows[thread];
      return { r: width / Math.sqrt(3), high, key: width * 1.1 };
    },
  },
} as const satisfies Record<Head, { item: Screw; says: string; of: (thread: Thread) => { r: number; high: number; key: number } }>;
export const headOf = (item: string | undefined): Head | null => (Object.keys(HEADS) as Head[]).find((one) => HEADS[one].item === item) ?? null;

/** The flat washer and the spring washer under a head or a nut, the spring washer pressed flat as it is once the screw is tight. */
export const washersOf = (thread: Thread) => {
  const { high, outer } = rulingOf("washer").rows[thread];
  return { flat: high, high: Number((high + rulingOf("spring_washer").rows[thread].high).toFixed(2)), r: outer / 2 };
};
/** The counterbore for a socket head, diameter and depth. */
export const sunkOf = (thread: Thread) => rulingOf("counterbore").rows[thread];
/** The sink for a countersunk head. `down` is how far the head lies under the face, `deep` how far its cone reaches. */
export const sinkOf = (thread: Thread) => {
  const { sharp, headDeep } = screwOf("countersunk").rows[thread];
  const { d } = rulingOf("sink").rows[thread];
  const down = (d - sharp) / 2;
  return { d, down, deep: down + headDeep };
};

const sized = <H extends (typeof KINDS)[Screw]>(item: Screw, kind: H, drawn: (row: ScrewOf<H>["rows"][Thread], thread: Thread) => { high: number; wide: number }): StockItem["make"] => (chosen) => {
  const thread = chosen.choice("thread", THREAD_NAMES);
  const { standard, name, strength, rows } = screwOf(kind);
  const row = rows[thread] as ScrewOf<H>["rows"][Thread];
  const length = long(chosen.number("length"), 200, "length");
  const lengths = lengthsOf(item, thread);
  if (!lengths.includes(length)) throw new Error(`${standard} has no ${thread} x ${length}. It comes as ${lengths.join(", ")}`);
  const { high, wide } = drawn(row, thread);
  const { d } = THREADS[thread];
  return {
    name: `${name} ${thread} x ${length}`,
    sizes: { thread, d, length, ...row, code: `${standard} - ${thread} x ${length} - ${strength}` },
    blocks: [...(high > 0 ? [round(wide, 0, high)] : []), round(d, -length, 0)],
    ports: [down("seat", 0), up("top", high)],
    source: standard,
    by: "standard",
  };
};
/** A washer of a kind, lying on z = 0. */
function ring(kind: "washer" | "spring_washer", thread: Thread, codeOf: (standard: string, form: string) => string): ReturnType<StockItem["make"]> {
  const { standard, form = "", name, rows }: Extract<Ruling, { kind: typeof kind }> = rulingOf(kind);
  const { bore, outer, high } = rows[thread];
  return { name: `${name} ${thread}`, sizes: { thread, bore, outer, high, code: codeOf(standard, form) }, blocks: [round(outer, 0, high, bore)], ports: [down("bottom", 0), up("top", high)], source: form ? `${standard}, form ${form}` : standard, by: "standard" };
}

const WITH = "thread (M3 to M16), length";
const SEAT = "seat (-z, under the head), top. The shank goes along -z.";

/** The threads a nut with a flange comes in. */
const FLANGED = THREAD_NAMES.filter((thread) => rulingOf("flange_nut").rows[thread]);

/** A nut on its seat, as round as a spanner needs it. */
function nut(kind: "nut" | "flange_nut", thread: Thread, rows: Partial<Record<Thread, { width: number; high: number; outer?: number }>>): StockPart {
  const { standard, name, strength } = rulingOf(kind);
  const row = rows[thread]!;
  const { d, drill } = THREADS[thread];
  return {
    name: `${name} ${thread}`,
    sizes: { thread, d, ...row, ...(row.outer && { drill }), code: `${standard} - ${thread} - ${strength}` },
    blocks: [...(row.outer ? [round(row.outer, 0, row.high * 0.4, d)] : []), round(row.width * 1.1, row.outer ? row.high * 0.4 : 0, row.high, d)],
    ports: [down("seat", 0, { hole: { thread, depth: row.high } }), up("top", row.high)],
    source: standard,
    by: "standard",
  };
}

export const FASTENERS = {
  socket_screw: {
    about: "Socket head cap screw, ISO 4762, 8.8",
    with: WITH,
    ports: "seat (under the head: place it on a hole's port; a counterbored hole takes the head by itself), top. The shank goes along -z.",
    make: sized("socket_screw", "socket", ({ head: wide, high }) => ({ high, wide })),
  },
  button_screw: {
    about: "Button head screw with a socket, ISO 7380-1, 010.9",
    with: WITH,
    ports: SEAT,
    make: sized("button_screw", "button", ({ head: wide, high }) => ({ high, wide })),
  },
  countersunk_screw: {
    about: "Countersunk screw with a socket, 90 degrees, ISO 10642, 010.9",
    with: WITH,
    ports: "seat (-z, at the top of its head: flush with the face), top. The shank goes along -z, and the length counts the head.",
    make: sized("countersunk_screw", "countersunk", ({ head: wide }) => ({ high: 0, wide })),
  },
  hexagon_screw: {
    about: "Hexagon head screw, thread up to the head, ISO 4017, 8.8",
    with: WITH,
    ports: SEAT,
    make: sized("hexagon_screw", "hexagon", ({ width, high }) => ({ high, wide: width * 1.1 })),
  },
  set_screw: {
    about: "Set screw with a flat point, ISO 4026, 45H",
    with: WITH,
    ports: "seat (-z, at its end with the socket), top. It goes along -z.",
    make: sized("set_screw", "set", (_, thread) => ({ high: 0, wide: THREADS[thread].d })),
  },
  hex_nut: {
    about: "Hexagon nut, ISO 4032, 8",
    with: "thread (M3 to M16)",
    ports: "seat (-z), top (+z)",
    make: (chosen) => nut("nut", chosen.choice("thread", THREAD_NAMES), rulingOf("nut").rows),
  },
  flange_nut: {
    about: "Hexagon nut with a flange in place of its washer, ISO 4161, 8",
    with: "thread (M5 to M10)",
    ports: "seat (-z), top (+z)",
    make: (chosen) => nut("flange_nut", chosen.choice("thread", FLANGED), rulingOf("flange_nut").rows),
  },
  washer: {
    about: "Plain washer, ISO 7089, 200 HV",
    with: "thread (M3 to M16)",
    ports: "bottom (-z), top (+z)",
    make(chosen) {
      const thread = chosen.choice("thread", THREAD_NAMES);
      const { strength } = rulingOf("washer");
      return ring("washer", thread, (standard) => `${standard} - ${thread.slice(1)} - ${strength}`);
    },
  },
  spring_washer: {
    about: "Spring washer, a split ring, DIN 127 B, drawn pressed flat",
    with: "thread (M3 to M16)",
    ports: "bottom (-z), top (+z)",
    make(chosen) {
      const thread = chosen.choice("thread", THREAD_NAMES);
      return ring("spring_washer", thread, (standard, form) => `${standard} - ${form} ${thread.slice(1)}`);
    },
  },
} satisfies Record<string, StockItem>;
