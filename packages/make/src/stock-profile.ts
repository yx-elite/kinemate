import type { PlanPort } from "@kinemate/schema";
import { entriesOf, type Entry, type EntryOf, type Kind, slotOf, type Thread } from "./catalogue.ts";
import { lanes, profileFor, profileOf } from "./profiles.ts";
import { down, long, round, type StockItem, type StockPart, threadOf, up, type With } from "./stock-shapes.ts";

// Aluminium profiles and what joins them, whoever makes them. The numbers come from the catalogue, and the drawing made from them is our own.

const NOT_SIZES = new Set(["kind", "id", "source", "maker", "short", "region", "metal", "slots", "threads", "slot", "guessed", "longest"]);
/** What the program that draws it gets, and its order code. */
const sizesOf = (entry: Entry): StockPart["sizes"] => ({ entry: entry.id, ...Object.fromEntries(Object.entries(entry).filter(([name]) => !NOT_SIZES.has(name))) }) as StockPart["sizes"];
const from = ({ maker, short, code, source }: Entry, real = code) => ({ source: `${maker}, drawing ${real}, ${source}`, maker: short, by: "maker" as const });
const unique = (values: readonly string[]) => [...new Set(values)];
/** What the usual maker has, for the words about a kind. */
const usual = <K extends Kind>(kind: K): EntryOf<K>[] => entriesOf(kind).filter(({ maker }, _, [first]) => maker === first!.maker);
const quoted = (values: readonly string[]) => unique(values).map((value) => `"${value}"`).join(", ");

/** The entry a plan names by its id, or else the usual one that has these choices. */
function picked<K extends Kind>(kind: K, chosen: With, choices: Partial<Record<string, string>>): EntryOf<K> {
  const all = entriesOf(kind);
  const found = chosen.has("entry") ? all.find(({ id }) => id === chosen.text("entry")) : all.find((entry) => Object.entries(choices).every(([name, value]) => (entry as Record<string, unknown>)[name] === value));
  if (found) return found;
  throw new Error(chosen.has("entry") ? `there is no "${chosen.text("entry")}" in the catalogue` : `there is none for ${Object.values(choices).join(", ")}: the usual ones are ${usual(kind).map(({ code }) => code).join(", ")}`);
}

export const profile: StockItem = {
  about: "Aluminium profile with slots along +z. Ask for one with `need`, by its size, slot and load",
  get with() {
    return `size (x by y; the usual ones: ${quoted(usual("profile").map(({ size }) => size))}), type (${quoted(usual("profile").map(({ type }) => type))}; standard when left out), or in place of both \`entry\`, as \`need\` names it; length`;
  },
  ports: "start (-z), end (+z), both with a thread in each core, left (-x), right (+x), front (-y), back (+y): the sides at half its length, with their slots side by side. `screws` into a side get slot nuts by themselves, and two profiles are joined with `bracket`",
  make(chosen) {
    const named = chosen.has("entry") ? chosen.text("entry") : null;
    const entry = named === null ? profileFor(chosen.text("size"), chosen.has("type") ? chosen.text("type") : "standard") : profileOf(named);
    if (!entry) throw new Error(`there is no profile "${named}" in the catalogue. Ask \`show_ports\` for one with \`need\``);
    const { code, type, w, d, thread, threadDeep, metal } = entry;
    const { cell, lip, id: slot } = slotOf(entry.slot);
    const length = long(chosen.number("length"), entry.longest, "length");
    const [nx, ny] = [lanes(w, cell).length, lanes(d, cell).length];
    const core = { hole: { thread, depth: threadDeep }, ...(nx * ny > 1 && { grid: { n: [nx, ny] as [number, number], pitch: [nx > 1 ? cell : 0, ny > 1 ? cell : 0] as [number, number] } }) };
    const side = (name: string, x: number, y: number, out: PlanPort["out"]): PlanPort => ({ name, at: [x, y, length / 2], out, along: "+z" });
    return {
      name: `Profile ${code}${type === "standard" ? "" : ` ${type}`} x ${length}`,
      sizes: { ...sizesOf(entry), length, cell, lip, slot },
      blocks: [{ shape: "box", from: [-w / 2, -d / 2, 0], to: [w / 2, d / 2, length] }],
      ports: [down("start", 0, core), up("end", length, core), side("left", -w / 2, 0, "-x"), side("right", w / 2, 0, "+x"), side("front", 0, -d / 2, "-y"), side("back", 0, d / 2, "+y")],
      material: metal.name,
      ...from(entry),
    };
  },
};

const slotIn = (chosen: With) => slotOf(chosen.text("for"));
const FOR = 'for ("30", "40": the profile)';

const NUT_TYPES = ["half_round", "rhombus", "spring"] as const;
const NUT_NAMES = { half_round: "Half round slot nut", rhombus: "Rhombus slot nut", spring: "Spring slot nut" };
/** The nut a program takes for a thread in this slot: the first of the catalogue, where the strong ones stand first. A spring nut only holds light things. */
export function nutFor(slot: string, thread: string): EntryOf<"slot_nut"> {
  const fits = entriesOf("slot_nut").filter((nut) => nut.slot === slot && nut.type !== "spring");
  const found = fits.find(({ threads }) => threads.includes(thread));
  if (found) return found;
  throw new Error(fits.length === 0 ? `the catalogue has no slot nut for the slot "${slot}"` : `a slot nut for a ${slotOf(slot).cell} mm profile comes with ${unique(fits.flatMap(({ threads }) => threads)).sort().join(", ")}, not ${thread}`);
}

export const slotNut: StockItem = {
  about: "Slot nut for a side of a profile",
  with: `type ("half_round", "rhombus", "spring"), ${FOR}, thread`,
  ports: "face (-z: on a side of the profile, over the middle of a slot, with x along it), thread (+z)",
  make(chosen) {
    const type = chosen.choice("type", NUT_TYPES);
    const slot = slotIn(chosen);
    const nut = picked("slot_nut", chosen, { type, slot: slot.id });
    const thread = chosen.choice("thread", nut.threads);
    const { d, drill } = threadOf(thread);
    const code = nut.code.replace("{d}", String(d));
    const top = nut.neck - slot.lip;
    const [x, y] = [nut.long / 2, nut.wide / 2];
    return {
      name: `${NUT_NAMES[type]} ${thread} for ${slot.cell} mm`,
      sizes: { ...sizesOf(nut), code, thread, lip: slot.lip, drill },
      blocks: [{ shape: "box", from: [nut.offset - x, -y, top - nut.high], to: [nut.offset + x, y, -slot.lip] }],
      ports: [down("face", 0), up("thread", top, { hole: { thread, depth: nut.high } })],
      ...from(nut, code),
    };
  },
};

/** The hammer head bolts with this thread for a slot, the shortest first. */
export const boltFor = (slot: string, thread: string) => entriesOf("hammer_bolt").filter((bolt) => bolt.slot === slot && bolt.thread === thread).sort((a, b) => a.length - b.length);

export const hammerBolt: StockItem = {
  about: "Hammer head bolt for a slot of a 40 mm profile: put in through the slot and turned by a quarter",
  with: "nothing",
  ports: "face (-z: on a side of the profile, over the middle of a slot, with x along it)",
  make(chosen) {
    const bolt = picked("hammer_bolt", chosen, {});
    const { lip } = slotOf(bolt.slot);
    const { d } = threadOf(bolt.thread);
    const [half, wide] = [bolt.mouthWide / 2, bolt.wide / 2];
    return {
      name: `Hammer head bolt ${bolt.thread} x ${bolt.length}`,
      sizes: { ...sizesOf(bolt), d, lip },
      blocks: [round(d, -lip, bolt.length - lip), { shape: "box", from: [-half, -wide, -lip - bolt.headHigh], to: [half, wide, -lip] }],
      ports: [down("face", 0), up("tip", bolt.length - lip)],
      ...from(bolt),
    };
  },
};

const inCorner: PlanPort[] = [down("foot", 0), { name: "back", at: [0, 0, 0], out: "-x", along: "+z" }];

/** The biggest gusset that is made for both slots. */
export function gussetFor(one: string, other: string): EntryOf<"gusset"> & { thread: Thread } {
  const fits = entriesOf("gusset").filter(({ slots }) => slots.includes(one) && slots.includes(other));
  if (fits.length === 0) throw new Error("the catalogue has no gusset for the slots of both");
  return fits.reduce((best, next) => (next.leg > best.leg ? next : best)) as EntryOf<"gusset"> & { thread: Thread };
}

/** An L of two legs, with its name. */
const inL = (name: string, entry: EntryOf<"gusset" | "angle_bracket">): StockPart => {
  const { size, leg, w, thick } = entry;
  return {
    name: `${name} ${size}`,
    sizes: sizesOf(entry),
    blocks: [{ shape: "box", from: [0, -w / 2, 0], to: [leg, w / 2, thick] }, { shape: "box", from: [0, -w / 2, 0], to: [thick, w / 2, leg] }],
    ports: inCorner,
    ...from(entry),
  };
};

export const gusset: StockItem = {
  about: "Gusset that joins two profiles at a right angle",
  with: 'size ("28x35" for 30 mm, "40x40" for 40 mm, "43x42" only for slots of 10 mm)',
  ports: "foot (-z, on one profile's face, with x along its slot), back (-x, on the other's). Both are at the inner corner",
  make: (chosen) => inL("Gusset", picked("gusset", chosen, chosen.has("entry") ? {} : { size: chosen.text("size") })),
};

export const angleBracket: StockItem = {
  about: "Angle bracket with countersunk holes, made for slots of 10 mm",
  with: "nothing",
  ports: "foot (-z), back (-x). Both are at the outer corner of its two faces",
  make: (chosen) => inL("Angle bracket", picked("angle_bracket", chosen, {})),
};

export const interiorBracket: StockItem = {
  about: "Hidden corner bracket that lies in the slots of two profiles, held by two grub screws",
  with: FOR,
  ports: "foot (-z, over the slot of one profile, with x along it), back (-x, over the other's). Both are at the inner corner",
  make(chosen) {
    const { id, lip, cell } = slotIn(chosen);
    const entry = picked("interior_bracket", chosen, { slot: id });
    const { neck, thick, wide, legX, legZ, thread } = entry;
    const [low, half] = [neck - lip - thick, wide / 2];
    return {
      name: `Interior bracket for ${cell} mm`,
      sizes: { ...sizesOf(entry), lip, drill: threadOf(thread).drill },
      blocks: [{ shape: "box", from: [low, -half, low], to: [low + legX, half, neck - lip] }, { shape: "box", from: [low, -half, low], to: [neck - lip, half, low + legZ] }],
      ports: inCorner,
      ...from(entry),
    };
  },
};

export const profileFastener: StockItem = {
  about: "Hidden joint: a spring plate behind the lips of one profile, with a screw into the end of the other. The first needs a hole for the key right behind it, which the shop drills",
  with: FOR,
  ports: "joint (-z: on the `end` of the profile that stops there, with x along the slot of the other)",
  make(chosen) {
    const { id, lip, cell } = slotIn(chosen);
    const entry = picked("profile_fastener", chosen, { slot: id });
    const { long: far, wide, thick, head, headHigh, d, length } = entry;
    const top = lip + thick;
    return {
      name: `Standard fastener for ${cell} mm`,
      sizes: { ...sizesOf(entry), lip },
      blocks: [{ shape: "box", from: [-far / 2, -wide / 2, lip], to: [far / 2, wide / 2, top] }, round(head, top, top + headHigh), round(d, top - length, top)],
      ports: [down("joint", 0)],
      ...from(entry),
    };
  },
};

export const endCap: StockItem = {
  about: "Plastic cover for the cut end of a profile",
  get with() {
    return `size (${quoted(usual("end_cap").map(({ size }) => size))})`;
  },
  ports: "under (-z: on the profile's `start` or `end`), top",
  make(chosen) {
    const entry = picked("end_cap", chosen, chosen.has("entry") ? {} : { size: chosen.text("size") });
    const { size, w, d, thick, guessed } = entry;
    const { source, maker } = from(entry);
    return {
      name: `End cap ${size}`,
      sizes: sizesOf(entry),
      blocks: [{ shape: "box", from: [-w / 2, -d / 2, 0], to: [w / 2, d / 2, thick] }],
      ports: [down("under", 0), up("top", thick)],
      source: guessed ? `${source}. ${guessed}` : source,
      maker,
      by: guessed ? "usual" : "maker",
    };
  },
};
