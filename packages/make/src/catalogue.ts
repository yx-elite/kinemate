import { PlanScrews, SupplyKind } from "@kinemate/schema";
import { z } from "zod";
import { MAKERS, STANDARDS } from "./catalogue/files.ts";

// Parts of makers and standards, read from data files and checked. Everything in here is in mm, N and kg, whatever unit a file has.

const mm = z.number().positive();
const some = z.number().nonnegative();
const Corner = z.tuple([z.number(), z.number(), some]);
const Steps = z.array(z.tuple([some, mm])).min(2);
const Common = { id: z.string().regex(/^[a-z0-9.-]+$/), source: z.string().min(1) };
const Coded = { ...Common, code: z.string().min(1) };
const InSlot = { slot: z.string(), mouthWide: mm };
const LongNut = { kind: z.literal("slot_nut"), ...Coded, ...InSlot, threads: z.array(z.string()).min(1), wide: mm, neck: some, high: mm, long: mm, offset: some };

/** Its thread, how deep it goes in and how high it stands out, and how wide it is there. `part` is the maker's own number for it. */
const InPort = { kind: z.literal("air_fitting"), ...Coded, part: z.string(), thread: z.string(), deep: mm, high: mm, wide: mm };
/** The same, with the tube it takes and its spanner. */
const WithTube = { ...InPort, tube: mm, flats: mm };

const MakerEntry = z.union([
  /** `body` is the upright piece round the thread, `axis` how high the tube goes in and `reach` how far from the thread's middle. `flow` in normal litres a minute, `torque` in Nm. */
  z.strictObject({ ...WithTube, form: z.enum(["flow_control", "elbow"]), body: mm, axis: mm, reach: mm, flow: mm.optional(), torque: mm.optional() }),
  z.strictObject({ ...WithTube, form: z.literal("straight") }),
  z.strictObject({ ...InPort, form: z.enum(["plug", "silencer"]), /** Its hexagon key. */ key: mm.optional() }),
  /** `bend`: the radius down to which it lets all its air through. */
  z.strictObject({ kind: z.literal("air_tube"), ...Coded, part: z.string(), d: mm, bend: mm }),
  /**
   * `slot` names how its slots look. `area` mm², `ix` and `iy` mm⁴ about its own x and y, `wx` and `wy` mm³ beside them. `section` is what is
   * drawn: corners as [x, y, r]. Its `slot` is half of one, from the middle of a cell out to the face. `hole` are the round holes near its
   * corners (from the edge, wide), `corner` a hollow counted from an outer corner, `middle` a quarter of the one round its middle.
   */
  z.strictObject({
    kind: z.literal("profile"), ...Coded, size: z.string(), w: mm, d: mm, type: z.string(), slot: z.string(), thread: z.string(), threadDeep: mm, longest: mm, area: mm, ix: mm, iy: mm, wx: mm, wy: mm,
    section: z.strictObject({ slot: z.array(Corner), r: some, core: mm, hole: z.tuple([mm, mm]).optional(), corner: z.array(Corner).optional(), middle: z.array(Corner).optional() }),
  }),
  /** `wide` under the lips, `mouthWide` and `neck` in the mouth, `high` without the ball or spring, `long` along the slot, `offset` from its thread to its middle. */
  z.strictObject({ ...LongNut, type: z.enum(["half_round", "spring"]), flat: mm, ball: mm }),
  z.strictObject({ ...LongNut, type: z.literal("rhombus"), straight: mm, slope: mm, turn: mm }),
  z.strictObject({ kind: z.literal("hammer_bolt"), ...Coded, ...InSlot, thread: z.string(), length: mm, wide: mm, headHigh: mm, turn: mm }),
  /** `slots` are those it is made for, and `at` where the program puts the screw in the long hole: two heads on their washers miss each other there. */
  z.strictObject({ kind: z.literal("gusset"), ...Coded, size: z.string(), slotWide: mm, slots: z.array(z.string()), thread: z.string(), at: mm, leg: mm, w: mm, thick: mm, wall: mm, end: mm, bow: some, edge: some, holeFrom: mm, holeTo: mm, hole: mm, ears: z.union([z.literal(0), z.tuple([mm, mm])]), tongue: mm, tongueHigh: mm, tongues: z.array(z.tuple([some, mm])) }),
  z.strictObject({ kind: z.literal("angle_bracket"), ...Coded, size: z.string(), slotWide: mm, leg: mm, w: mm, thick: mm, at: mm, wall: mm, hole: mm, head: mm, sink: mm }),
  /** `thick` is that of a leg, from its neck to its bottom. */
  z.strictObject({ kind: z.literal("interior_bracket"), ...Coded, ...InSlot, thread: z.string(), wing: mm, legX: mm, legZ: mm, atX: mm, atZ: mm, thick: mm, wide: mm, flat: mm, straight: mm, neck: mm }),
  z.strictObject({ kind: z.literal("profile_fastener"), ...Coded, ...InSlot, thread: z.string(), d: mm, length: mm, head: mm, headHigh: mm, key: mm, thick: mm, long: mm, wide: mm, over: mm, deep: mm }),
  z.strictObject({ kind: z.literal("end_cap"), ...Coded, size: z.string(), w: mm, d: mm, cell: mm, thick: mm, peg: mm, pegLong: mm, guessed: z.string().optional().describe("What the maker doesn't say, when sizes are our own.") }),
]);
/** How a slot looks: `line` is half of one by how deep one is under the face, [depth, half of its width], straight between two. `lip` is the edge over it, `cell` how far it is to the next, `short` what a plan may call it. */
const Slot = z.strictObject({ id: Common.id, short: z.string().optional(), wide: mm, cell: mm, lip: mm, line: Steps });
const Unit = z.enum(["mm", "inch"]);
/** `e` and `yield` in N/mm², `density` in kg for each mm³. */
const Metal = z.strictObject({ name: z.string(), e: mm, yield: mm, density: mm });
const MakerFile = z.strictObject({ maker: z.string(), short: z.string(), /** What it is asked for as a maker. */ supplies: z.array(SupplyKind), region: z.string(), unit: Unit, about: z.string(), /** What its profiles are made of. */ metal: Metal.optional(), slots: z.array(Slot), entries: z.array(MakerEntry) });

export type Thread = NonNullable<PlanScrews["thread"]>;
export const THREAD_NAMES = PlanScrews.shape.thread.unwrap().options;
const perThread = <T extends z.ZodType>(row: T) => z.record(z.enum(THREAD_NAMES), row);
const Ruled = { ...Common, standard: z.string(), form: z.string().optional() };
const screw = <H extends string, R extends z.ZodRawShape>(head: H, row: R) =>
  z.strictObject({ kind: z.literal("screw"), ...Ruled, name: z.string(), head: z.literal(head), strength: z.string(), /** Lengths that only this kind comes in. */ also: z.array(mm).optional(), /** The shortest and the longest. */ ranges: perThread(z.tuple([mm, mm])), rows: perThread(z.strictObject(row)) });
/** By diameter. `zone` is the fit of what goes in a hole. */
const perPin = <T extends z.ZodType>(row: T) => z.record(z.string().regex(/^\d+$/), row);
const Pinned = { name: z.string(), zone: z.string() };
const StandardEntry = z.union([
  screw("socket", { head: mm, high: mm, key: mm }),
  screw("button", { head: mm, high: mm, key: mm }),
  /** `sharp` is where the cone would end in a sharp rim, `head` the least real diameter, `headDeep` how high the head is. */
  screw("countersunk", { sharp: mm, head: mm, headDeep: mm, key: mm }),
  screw("hexagon", { width: mm, high: mm }),
  screw("set", { key: mm, keyDeep: mm }),
  z.strictObject({ kind: z.literal("nut"), ...Ruled, name: z.string(), strength: z.string(), rows: perThread(z.strictObject({ width: mm, high: mm })) }),
  /** `outer` is its flange, `seat` how wide that bears, `edge` how high its rim is. */
  z.strictObject({ kind: z.literal("flange_nut"), ...Ruled, name: z.string(), strength: z.string(), rows: z.partialRecord(z.enum(THREAD_NAMES), z.strictObject({ width: mm, high: mm, outer: mm, seat: mm, edge: mm })) }),
  z.strictObject({ kind: z.literal("washer"), ...Ruled, name: z.string(), strength: z.string(), rows: perThread(z.strictObject({ bore: mm, outer: mm, high: mm })) }),
  z.strictObject({ kind: z.literal("spring_washer"), ...Ruled, name: z.string(), rows: perThread(z.strictObject({ bore: mm, outer: mm, high: mm })) }),
  z.strictObject({ kind: z.literal("pin"), ...Ruled, ...Pinned, ranges: perPin(z.tuple([mm, mm])), rows: perPin(z.strictObject({ c: mm })) }),
  /** `c` is the lead at its lower end, `sink` how wide its thread starts. */
  z.strictObject({ kind: z.literal("pull_pin"), ...Ruled, ...Pinned, ranges: perPin(z.tuple([mm, mm])), rows: perPin(z.strictObject({ c: mm, thread: z.enum(["M4", "M5", "M6"]), sink: mm, threadDeep: mm, drillDeep: mm })) }),
  /** `long` stands out of its seat, and the last `cone` of that leads in. `shank` goes in, `shankLong` deep. `land` is what the flattened one keeps of its round on each side. */
  z.strictObject({ kind: z.literal("locating_pin"), ...Ruled, ...Pinned, shankZone: z.string(), rows: perPin(z.strictObject({ long: mm, cone: mm, shank: mm, shankLong: mm, land: mm })) }),
  z.strictObject({ kind: z.literal("counterbore"), ...Ruled, rows: perThread(z.strictObject({ d: mm, deep: mm })) }),
  z.strictObject({ kind: z.literal("sink"), ...Ruled, angle: z.literal(90), rows: perThread(z.strictObject({ d: mm })) }),
]);
/** `drill` is the tapping drill and `clear` the medium clearance hole. */
const StandardFile = z.strictObject({ system: z.string(), region: z.string(), unit: Unit, about: z.string(), lengths: z.array(mm), pins: z.array(mm), threads: perThread(z.strictObject({ d: mm, pitch: mm, drill: mm, clear: mm })), entries: z.array(StandardEntry) });

/** How often a number holds a length in it. What is not here is a length. */
const POWER: Record<string, number> = { area: 2, wx: 3, wy: 3, ix: 4, iy: 4, angle: 0, flow: 0, torque: 0 };
/** The same in mm. */
function inMm<T>(value: T, unit: z.infer<typeof Unit>, name = ""): T {
  if (unit === "mm") return value;
  if (typeof value === "number") return Number((value * 25.4 ** (POWER[name] ?? 1)).toPrecision(8)) as T;
  if (Array.isArray(value)) return value.map((one) => inMm(one, unit, name)) as T;
  return value && typeof value === "object" ? (Object.fromEntries(Object.entries(value).map(([key, one]) => [key, inMm(one, unit, key)])) as T) : value;
}

type Made = z.infer<typeof MakerEntry>;
/** Whose it is stands with each entry, and what it is made of with a profile. */
type From = { maker: string; short: string; region: string };
export type Entry = (Exclude<Made, { kind: "profile" }> & From) | (Extract<Made, { kind: "profile" }> & From & { metal: z.infer<typeof Metal> });
export type Kind = Entry["kind"];
export type EntryOf<K extends Kind> = Extract<Entry, { kind: K }>;
export type Slot = z.infer<typeof Slot>;
export type Ruling = z.infer<typeof StandardEntry> & { region: string };

function read<T>(shape: z.ZodType<T>, file: unknown, at: number): T {
  const found = shape.safeParse(file);
  if (!found.success) throw new Error(`File ${at + 1} of the catalogue can't be read: ${z.prettifyError(found.error)}`);
  return found.data;
}
export const MAKER_FILES = MAKERS.map((file, at) => read(MakerFile, file, at));
const standards = STANDARDS.map((file, at) => read(StandardFile, file, at));

export const SLOTS: Slot[] = MAKER_FILES.flatMap(({ slots, unit }) => inMm(slots, unit));
export const ENTRIES: Entry[] = MAKER_FILES.flatMap(({ entries, maker, short, region, metal, unit }) => inMm(entries, unit).map((entry): Entry => {
  if (entry.kind !== "profile") return { ...entry, maker, short, region };
  if (!metal) throw new Error(`"${entry.id}" is a profile, and its file doesn't say of what metal`);
  return { ...entry, maker, short, region, metal };
}));
export const RULINGS: Ruling[] = standards.flatMap(({ entries, region, unit }) => inMm(entries, unit).map((entry): Ruling => ({ ...entry, region })));
const [usual] = standards.map(({ lengths, pins, threads, unit }) => inMm({ lengths, pins, threads }, unit));
/** Lengths of screws and pins one can buy, and the threads themselves, as the usual standard has them. */
export const { lengths: LENGTHS, pins: PINS, threads: THREAD_ROWS } = usual!;

for (const ids of [SLOTS, [...ENTRIES, ...RULINGS]].map((list) => list.map(({ id }) => id))) {
  const twice = ids.find((id, at) => ids.indexOf(id) !== at);
  if (twice) throw new Error(`"${twice}" is twice in the catalogue`);
}
for (const entry of ENTRIES) for (const slot of "slots" in entry ? entry.slots : "slot" in entry ? [entry.slot] : []) if (!SLOTS.some(({ id }) => id === slot)) throw new Error(`"${entry.id}" names a slot "${slot}" that the catalogue doesn't have`);

export const entriesOf = <K extends Kind>(kind: K) => ENTRIES.filter((entry): entry is EntryOf<K> => entry.kind === kind);
export const entryOf = <K extends Kind>(kind: K, id: unknown) => entriesOf(kind).find((entry) => entry.id === id) ?? null;
/** A slot by its id or its short name. */
export function slotOf(name: string): Slot {
  const slot = SLOTS.find(({ id, short }) => id === name || short === name);
  if (!slot) throw new Error(`there is no slot "${name}" in the catalogue`);
  return slot;
}
/** What a plan calls a slot: its short name, where that means this one. */
export const nameOfSlot = ({ id, short }: Slot) => (short && slotOf(short).id === id ? short : id);

type RulingKind = Ruling["kind"];
/** The usual standard for a nut, a washer, a hole and so on. */
export function rulingOf<K extends Exclude<RulingKind, "screw">>(kind: K): Extract<Ruling, { kind: K }> {
  return RULINGS.find((one): one is Extract<Ruling, { kind: K }> => one.kind === kind)!;
}
export type ScrewOf<H> = Extract<Ruling, { kind: "screw"; head: H }>;
/** The usual standard for a screw with this head. */
export const screwOf = <H extends Extract<Ruling, { kind: "screw" }>["head"]>(head: H): ScrewOf<H> => RULINGS.find((one): one is ScrewOf<H> => one.kind === "screw" && one.head === head)!;
