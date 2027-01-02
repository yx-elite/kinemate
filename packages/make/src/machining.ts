import { materialOn } from "./lines.ts";
import { add, cross, dot, type Vec } from "./matrix.ts";
import type { Block, Feature, Part, Problem, Resolved } from "./resolve.ts";

// Can a shop make it? Each made part is looked at as it is cut from one piece: what a cutter and a drill reach, how thin the walls
// get, and from how many sides it has to be clamped. All from the plan's numbers, in the part's own frame, with no AI. The limits are
// those of public design guides, each named in the finding; where they say nothing the limit is our own, and says so.

const GUIDES = { hubs: "Protolabs Network, CNC machining design guide", fictiv: "Fictiv, CNC machining design guide", protolabs: "Protolabs, CNC turning design guidelines", own: "our own limit" } as const;
/** What a part is cut from, as far as the limits differ. */
type Stuff = "steel" | "aluminium" | "plastic";
/** How deep a cutter reaches, in its own diameters. Past this no usual one gets to the floor. */
const REACH: Record<Stuff, number> = { steel: 5, aluminium: 10, plastic: 15 };
/** Walls in mm: under the first a part doesn't survive, and under the second it costs care. */
const WALLS: Record<Stuff, readonly [number, number]> = { steel: [0.5, 0.8], aluminium: [0.5, 0.8], plastic: [1, 1.5] };
/** Holes, in their own diameters: what a drill does at most, and what is easy. */
const DRILLS = { most: 12, easy: 6 };
/** The narrowest hole with usual tools, and the narrowest at all, in mm. */
const NARROW = { most: 0.5, easy: 2.5 };
/** A thread longer than this holds no more, in its own diameters. */
const THREAD = 3;
/** A wall stands still while it is cut up to this height, in its own thickness. */
const TALL = 4;
/** A turned part bends away from the tool when it is longer than this, in its own diameters. */
const SLIM = 8;
/** The largest machines there are, in mm: three ways to mill, and diameter with length to turn. */
const LARGEST = { milled: [2000, 1000, 800], turned: [500, 1000] } as const;
/** More sides than this to clamp it from make a part dear. */
const SIDES = 4;

export type Machining = {
  part: string;
  how: "milled" | "turned" | "welded" | null;
  /** From how many sides it has to be clamped, or of how many pieces it is welded. Null when it wasn't looked at. */
  setups: number | null;
  /** What can't be made. */
  faults: Problem[];
  /** What can be made, and costs more than it has to. */
  costly: Problem[];
  /** What nobody looked at, and why. */
  unseen: "rubber" | "written" | "teeth" | null;
};

const WAYS: readonly Vec[] = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
const OFF = 0.02;
const mm = (x: number) => String(Number(x.toFixed(x < 10 ? 1 : 0)));
const placeOf = (at: Vec) => `(${at.map(mm).join(", ")})`;
const sizeAlong = (box: { from: Vec; to: Vec }, way: Vec) => Math.abs(dot(add(box.to, box.from, -1), way));

/** What its material cuts like. Null for what no one cuts, such as rubber. */
export function stuffOf(material: string | null): Stuff | null {
  if (/\b(NBR|EPDM|FKM|VMQ|silicone|rubber|PU|TPU|foam)\b/i.test(material ?? "")) return null;
  if (/\b(POM|PE|PA\d*|PEEK|PTFE|PC|PMMA|PVC|ABS|plastic|nylon)\b/i.test(material ?? "")) return "plastic";
  return /\b(AW|Al|aluminium|brass|CuZn|CuSn|bronze)\b/i.test(material ?? "") ? "aluminium" : "steel";
}

const isTurned = ({ blocks }: Pick<Part, "blocks">) => {
  const [first] = blocks;
  return blocks.every((block) => {
    if (first?.shape !== "round" || block.shape !== "round" || Math.abs(dot(block.axis, first.axis)) < 0.999) return false;
    const aside = add(block.at, first.at, -1);
    return Math.hypot(...add(aside, first.axis, -dot(aside, first.axis))) < 0.01;
  });
};

/** One made part, as a shop would look at its drawing. */
export function machiningOf(part: Part): Machining {
  const stuff = stuffOf(part.material);
  if (!stuff) return { part: part.id, how: null, setups: null, faults: [], costly: [], unseen: "rubber" };
  const faults: Problem[] = [];
  const costly: Problem[] = [];
  const tell = (list: Problem[], text: string, from: keyof typeof GUIDES) => list.some((one) => one.text.startsWith(text)) || list.push({ about: part.id, text: `${text} [${GUIDES[from]}]` });
  const how = part.how === "turned" && !part.blocks.some(({ shape }) => shape === "round") ? "milled" : (part.how ?? (isTurned(part) ? "turned" : "milled"));
  /** The sides each thing can be cut from. One of each has to be clamped up. */
  const needs: Vec[][] = [];
  const look = { part, stuff, fault: (text: string, from: keyof typeof GUIDES) => tell(faults, text, from), cost: (text: string, from: keyof typeof GUIDES) => tell(costly, text, from), needs, how };
  // What is welded was cut plate by plate before: nothing of another plate stands in the way then.
  for (const piece of how === "welded" ? part.blocks.map((block) => plateOf(part, block)) : [part]) {
    for (const feature of piece.features) if (feature.kind === "pocket") lookAtPocket({ ...look, part: piece }, feature);
    lookAtHoles({ ...look, part: piece });
  }
  lookAtSize(look);
  if (how === "milled") (lookAtCorners(look), lookAtFaces(look));
  const turned = how === "turned" ? part.blocks.find((block) => block.shape === "round") : undefined;
  const along = (ways: Vec[]) => turned !== undefined && ways.some((way) => Math.abs(dot(way, turned.axis)) > 0.999);
  const setups = turned ? Math.max(1, fewest([...needs.filter(along), ...fromItsEnds(part, turned.axis)])) + fewest(needs.filter((ways) => !along(ways))) : fewest(needs);
  if (how === "welded") return { part: part.id, how, setups: part.weldment?.pieces.length ?? part.blocks.length, faults, costly, unseen: null };
  if (setups > SIDES) look.cost(`it has to be clamped from ${setups} sides, and ${SIDES} or fewer are usual`, "own");
  return { part: part.id, how, setups: Math.max(1, setups), faults, costly, unseen: part.build ? "written" : part.features.some(({ kind }) => kind === "teeth") ? "teeth" : null };
}
type Look = { part: Part; stuff: Stuff; how: NonNullable<Machining["how"]>; fault: (text: string, from: keyof typeof GUIDES) => void; cost: (text: string, from: keyof typeof GUIDES) => void; needs: Vec[][] };

/**
 * The ends a turned part is turned from. Its outside gets smaller to one end: from there. To both ends: it is turned round once. The same
 * for a bore that gets wider to both ends, such as one with a bearing seat at each.
 */
function fromItsEnds({ blocks }: Part, axis: Vec): Vec[][] {
  const rounds = blocks.flatMap((block) => {
    if (block.shape !== "round" || Math.abs(dot(block.axis, axis)) < 0.999) return [];
    const ends = [dot(block.at, axis), dot(add(block.at, block.axis, block.length), axis)];
    return [{ low: Math.min(...ends), high: Math.max(...ends), d: block.d, bore: block.bore }];
  });
  const places = [...new Set(rounds.flatMap(({ low, high }) => [low, high]))].sort((a, b) => a - b);
  const steps = places.slice(1).flatMap((to, k) => {
    const there = rounds.filter(({ low, high }) => low < to - OFF && high > places[k]! + OFF);
    return there.length > 0 ? [{ out: Math.max(...there.map(({ d }) => d)), bore: Math.min(...there.map(({ bore }) => bore)) }] : [];
  });
  /** `sizes` along the axis, the biggest where the part stays whole: every smaller one before it or behind it is cut from that end. */
  const ends = (sizes: number[]) => {
    const most = Math.max(...sizes) - OFF;
    const whole = sizes.map((size) => size >= most);
    return [...(whole[0] ? [] : [[wayOf(minus(axis))]]), ...(whole.at(-1) ? [] : [[wayOf(axis)]])];
  };
  return [...ends(steps.map(({ out }) => out)), ...ends(steps.map(({ bore }) => -bore))];
}

/** One plate of a welded part, with the holes and pockets that are in it. */
function plateOf(part: Part, block: Block): Part {
  const alone = { ...part, blocks: [block] };
  return { ...alone, ports: part.ports.filter(({ hole, out, spots }) => hole && spots.some((spot) => materialOn(alone, add(spot, out, -OFF), minus(out)).some(([from, to]) => from < OFF && to > OFF))) };
}

/** The fewest sides from which everything can be cut. */
function fewest(needs: readonly Vec[][]): number {
  let left = needs.filter((ways) => ways.length > 0);
  let sides = 0;
  while (left.length > 0) {
    const counts = WAYS.map((way) => left.filter((ways) => ways.includes(way)).length);
    const best = WAYS[counts.indexOf(Math.max(...counts))]!;
    left = left.filter((ways) => !ways.includes(best));
    sides++;
  }
  return sides;
}

/** The part as it is once its holes are drilled too, for what a tool passes on its way. `wider`: only holes at least this wide let it through. */
function freeFrom(part: Part, at: Vec, way: Vec, wider: number): boolean {
  const spans = materialOn(part, add(at, way, OFF), way).filter(([, to]) => to > OFF);
  if (spans.every(([from, to]) => to - Math.max(0, from) < OFF)) return true;
  return part.ports.some(({ hole, out, spots }) => hole && Math.abs(dot(out, way)) > 0.999 && Math.max(hole.d, hole.head?.d ?? 0) >= wider - OFF && hole.depth === null && spots.some((spot) => Math.hypot(...add(add(at, spot, -1), way, -dot(add(at, spot, -1), way))) < 0.05));
}
const wayOf = (way: Vec) => WAYS.find((one) => dot(one, way) > 0.999)!;
const minus = (way: Vec) => way.map((x) => -x || 0) as Vec;

function lookAtPocket({ part, stuff, fault, cost, needs, how }: Look, pocket: Extract<Feature, { kind: "pocket" }>) {
  const { name, from, to, opens, r } = pocket;
  const middle = from.map((x, k) => (x + to[k]!) / 2) as Vec;
  const own = { ...part, features: part.features.filter((feature) => feature !== pocket) };
  const flat = [0, 1, 2].filter((k) => Math.abs(opens[k]!) < 0.5);
  /** Places in the pocket, seen along the way the cutter comes. */
  const spots = [-0.9, 0, 0.9].flatMap((u) => [-0.9, 0, 0.9].map((v) => middle.map((x, k) => x + (k === flat[0] ? u : k === flat[1] ? v : 0) * ((to[k]! - from[k]!) / 2 - (k === flat[0] || k === flat[1] ? r * 0.3 : 0))) as Vec));
  const height = sizeAlong({ from, to }, opens);
  const lowest = dot(middle, opens) - height / 2;
  // How deep it goes in material, and what stands between it and the cutter.
  const runs = spots.map((spot) => materialOn(own, add(spot, opens, -height / 2), opens));
  const inIt = runs.map((spans) => spans.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, height) - Math.max(a, 0)), 0));
  if (Math.max(...inIt) < OFF) return;
  const top = Math.max(...runs.map((spans) => Math.max(0, ...spans.filter(([a]) => a < height - OFF).map(([, b]) => Math.min(b, height)))));
  const under = runs.every((spans) => spans.every(([, b]) => b < OFF || b > 0) && !materialOn(own, spots[runs.indexOf(spans)]!, minus(opens)).some(([, b]) => b > height / 2 + OFF));
  const open = runs.every((spans) => !spans.some(([, b]) => b > height + OFF));
  if (!open && !under) return fault(`pocket "${name}" can't be reached: the part's own material stands in the way of the cutter, which comes in along ${said(opens)}. Turn \`opens\` to a free side, or open the pocket up`, "own");
  needs.push([...(open ? [wayOf(opens)] : []), ...(under ? [wayOf(minus(opens))] : [])]);
  // Its corners and its depth. One with no wall beside it has no corner.
  const walls = flat.flatMap((k) => [-1, 1].map((side) => wallBeside(own, pocket, k, side, lowest, top)));
  const corners = [[0, 2], [0, 3], [1, 2], [1, 3]].filter(([a, b]) => walls[a!] !== null && walls[b!] !== null).length;
  const width = Math.min(...flat.map((k) => to[k]! - from[k]!));
  if (corners > 0 && how !== "turned") {
    if (r < 0.5) fault(`pocket "${name}" has sharp inner corners (r ${mm(r)}), ${mm(top)} mm deep: a round cutter leaves a radius. Give it an \`r\` of 3 mm or more, better a third of its depth`, "hubs");
    else if (top > REACH[stuff] * 2 * r + OFF) fault(`pocket "${name}" is ${mm(top)} mm deep with corners of r ${mm(r)}: a cutter that fits them reaches ${mm(REACH[stuff] * 2 * r)} mm in ${stuff} (${REACH[stuff]} x its diameter). Make r ${mm(Math.ceil((top / REACH[stuff] / 2) * 2) / 2)} or more`, "fictiv");
    else if (top > 4 * width) cost(`pocket "${name}" is ${mm(top)} mm deep and only ${mm(width)} mm wide: up to 4 x its width is easy`, "hubs");
  }
  const thin = Math.min(...walls.filter((wall) => wall !== null));
  const floor = floorUnder(own, pocket, lowest);
  for (const [what, thick] of [["beside", thin], ["under", floor]] as const) {
    const [least, easy] = WALLS[stuff];
    if (thick < least - OFF) fault(`pocket "${name}" leaves only ${thick.toFixed(1)} mm of material ${what} it, and ${least} mm is the least in ${stuff === "plastic" ? "plastic" : "metal"}`, "hubs");
    else if (thick < easy - OFF) cost(`pocket "${name}" leaves only ${thick.toFixed(1)} mm of material ${what} it: ${easy} mm or more is easy`, "hubs");
    else if (what === "beside" && top > TALL * thick + OFF) cost(`the wall beside pocket "${name}" is ${mm(top)} mm high and ${mm(thick)} mm thick: up to ${TALL} x its thickness it stands still while it is cut`, "hubs");
  }
}
const said = (way: Vec) => `${way.some((x) => x < -0.5) ? "-" : "+"}${"xyz"[way.findIndex((x) => Math.abs(x) > 0.5)]}`;

/** How thick the wall beside a pocket is at its thinnest. Null when the pocket is open there. */
function wallBeside(part: Part, { from, to, opens }: Extract<Feature, { kind: "pocket" }>, k: number, side: number, lowest: number, deep: number): number | null {
  const way = [0, 0, 0].map((_, i) => (i === k ? side : 0)) as Vec;
  const along = cross(opens, way);
  const middle = from.map((x, i) => (x + to[i]!) / 2) as Vec;
  const edge = add(middle, way, (to[k]! - from[k]!) / 2);
  const found: number[] = [];
  for (const u of [-0.4, -0.2, 0, 0.2, 0.4])
    for (const h of [0.15, 0.5, 0.85]) {
      const at = add(add(edge, along, u * sizeAlong({ from, to }, along)), opens, lowest + h * deep - dot(edge, opens));
      const first = materialOn(part, at, way).find(([, b]) => b > OFF);
      if (first && first[0] < OFF) found.push(first[1]);
    }
  return found.length > 0 ? Math.min(...found) : null;
}

/** How much is left under a pocket's floor. Infinity when it goes right through. */
function floorUnder(part: Part, { from, to, opens }: Extract<Feature, { kind: "pocket" }>, lowest: number): number {
  const middle = from.map((x, i) => (x + to[i]!) / 2) as Vec;
  const at = add(middle, opens, lowest - dot(middle, opens));
  const first = materialOn(part, at, minus(opens)).find(([a, b]) => b > OFF && a < OFF);
  return first ? first[1] : Infinity;
}

function lookAtHoles({ part, stuff, fault, cost, needs }: Look) {
  for (const { name, hole, out, spots } of part.ports) {
    if (!hole) continue;
    const thick = Math.max(...spots.map((spot) => materialOn(part, add(spot, out, -OFF), minus(out)).reduce((most, [a, b]) => (a < (hole.depth ?? 1e5) ? Math.max(most, b) : most), 0)));
    // Across a tube a drill is in metal only for one wall at a time.
    const longest = Math.max(...spots.flatMap((spot) => materialOn(part, add(spot, out, -OFF), minus(out)).filter(([a]) => a < (hole.depth ?? 1e5)).map(([a, b]) => b - Math.max(0, a))), 0);
    const deep = Math.min(hole.depth ?? longest, longest) - (hole.head?.depth ?? 0);
    const ratio = deep / hole.d;
    if (hole.d < NARROW.most) fault(`the hole at "${name}" is ${hole.d} mm wide, and ${NARROW.most} mm is the least`, "hubs");
    else if (hole.d < NARROW.easy - 0.01) cost(`the hole at "${name}" is ${hole.d} mm wide: ${NARROW.easy} mm or more needs no special drill`, "hubs");
    // A hole right through can be drilled from both sides.
    const reach = hole.depth === null ? ratio / 2 : ratio;
    if (hole.long && reach > REACH[stuff] + 0.01) fault(`the slot at "${name}" is ${mm(deep)} mm deep and ${mm(hole.d)} mm wide: a cutter goes ${REACH[stuff]} x its diameter deep at most`, "hubs");
    if (reach > DRILLS.most + 0.01) fault(`the hole at "${name}" is ${mm(deep)} mm deep and ${mm(hole.d)} mm wide: a drill goes ${DRILLS.most} x its diameter deep at most, ${mm(DRILLS.most * hole.d)} mm`, "fictiv");
    else if (ratio > DRILLS.easy + 0.01) cost(`the hole at "${name}" is ${mm(deep)} mm deep and ${mm(hole.d)} mm wide: up to ${DRILLS.easy} x its diameter is easy`, "hubs");
    if (hole.thread && deep > THREAD * hole.outer + 2 * (hole.outer - hole.d) + 0.5) cost(`the thread ${hole.thread} at "${name}" is ${mm(deep)} mm long: more than ${THREAD} x its diameter holds no more`, "hubs");
    const left = Math.min(...spots.map((spot) => (hole.depth === null ? Infinity : (materialOn(part, add(spot, out, -hole.depth), minus(out)).find(([a, b]) => a < OFF && b > OFF)?.[1] ?? Infinity))));
    const [least] = WALLS[stuff];
    if (left < least) fault(`the hole at "${name}" leaves only ${left.toFixed(1)} mm under its floor, and ${least} mm is the least`, "hubs");
    const wide = ((hole.head?.d ?? hole.d) + (hole.long ?? 0)) / 2;
    const beside = cross(out, Math.abs(out[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
    const other = cross(out, beside);
    /** A drill needs a free line over its whole width, or a wider hole on the same axis. */
    const free = (at: Vec, way: Vec) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([u, v]) => freeFrom(part, add(add(at, beside, u! * wide * 0.95), other, v! * wide * 0.95), way, 2 * wide)) || freeFrom(part, at, way, 2 * wide + OFF);
    const ways = [...(spots.every((spot) => free(spot, out)) ? [wayOf(out)] : []), ...(hole.depth === null && !hole.head && spots.every((spot) => free(add(spot, out, -thick), minus(out))) ? [wayOf(minus(out))] : [])];
    if (ways.length > 0) needs.push(ways);
    else fault(`the hole at "${name}" can't be drilled: the part's own material stands in the way of the drill at ${placeOf(spots.find((spot) => !free(spot, out)) ?? spots[0]!)}`, "own");
  }
}

function lookAtSize({ part, fault, cost, how }: Look) {
  if (how === "welded") return;
  if (how === "milled") {
    const size = add(part.box.to, part.box.from, -1).sort((a, b) => b - a);
    if (size.some((x, k) => x > LARGEST.milled[k]!)) fault(`it is ${size.map(mm).join(" x ")} mm, larger than a large milling machine takes (${LARGEST.milled.join(" x ")} mm)`, "hubs");
    return;
  }
  const rounds = part.blocks.filter((block) => block.shape === "round");
  const length = sizeAlong(part.box, rounds[0]!.axis);
  const d = Math.max(...rounds.map((block) => block.d));
  if (d > LARGEST.turned[0] || length > LARGEST.turned[1]) fault(`it is ${mm(d)} mm across and ${mm(length)} mm long, larger than a lathe takes (${LARGEST.turned.join(" x ")} mm)`, "hubs");
  else if (length > SLIM * d) cost(`it is ${mm(length)} mm long and ${mm(d)} mm across: up to ${SLIM} x its diameter it stays straight while it is turned`, "fictiv");
  for (const { bore, length: deep, d: outer } of rounds) {
    if (bore && (outer - bore) / 2 < WALLS.steel[0]) fault(`its wall round the bore of ${mm(bore)} mm is ${((outer - bore) / 2).toFixed(1)} mm thick, and ${WALLS.steel[0]} mm is the least`, "protolabs");
    if (bore && deep / 2 > DRILLS.most * bore) fault(`its bore of ${mm(bore)} mm is ${mm(deep)} mm long: a drill goes ${DRILLS.most} x its diameter deep at most from each end`, "fictiv");
  }
}

const inside = (part: Part, at: Vec) => materialOn(part, add(at, [0, 0, 1], -OFF / 2), [0, 0, 1]).some(([a, b]) => a < OFF / 2 && b > OFF / 2);

/** Where three flat sides of its blocks meet in a hollow: an edge there no round cutter makes. */
function lookAtCorners({ part, fault }: Look) {
  const boxes = part.blocks.filter((block) => block.shape === "box");
  const lines = [0, 1, 2].map((k) => [...new Set(boxes.flatMap(({ from, to }) => [from[k]!, to[k]!]))]);
  const near = 0.5;
  for (const x of lines[0]!)
    for (const y of lines[1]!)
      for (const z of lines[2]!) {
        const empty = [0, 1, 2, 3, 4, 5, 6, 7].filter((k) => !inside(part, [x + (k & 1 ? near : -near), y + (k & 2 ? near : -near), z + (k & 4 ? near : -near)]));
        if (empty.length === 1) return fault(`its blocks leave a hollow with a sharp inner corner at ${placeOf([x, y, z])}: a round cutter leaves a radius. Make the hollow a pocket with an \`r\`, or say \`how: "welded"\` when it is put together from plates`, "hubs");
      }
}

/** Every side of its blocks and pockets that lies inside the blank: a tool has to get there from somewhere. */
function lookAtFaces({ part, fault, needs }: Look) {
  const solids = [...part.blocks.filter((block) => block.shape === "box")];
  for (const { from, to } of solids)
    for (const k of [0, 1, 2])
      for (const side of [0, 1]) {
        const level = side ? to[k]! : from[k]!;
        if (Math.abs(level - (side ? part.box.to : part.box.from)[k]!) < OFF) continue;
        const way = [0, 0, 0].map((_, i) => (i === k ? (side ? 1 : -1) : 0)) as Vec;
        const [a, b] = [0, 1, 2].filter((i) => i !== k) as [number, number];
        for (const u of [0.1, 0.5, 0.9])
          for (const v of [0.1, 0.5, 0.9]) {
            const at = [0, 0, 0].map((_, i) => (i === k ? level : from[i]! + (to[i]! - from[i]!) * (i === a ? u : i === b ? v : 0))) as Vec;
            const over = add(at, way, 0.3);
            if (inside(part, over) || !inside(part, add(at, way, -0.3))) continue;
            const ways = WAYS.filter((one) => dot(one, way) > -0.5 && !materialOn(part, over, one).some(([, end]) => end > OFF));
            if (ways.length === 0) return fault(`no tool gets to its inner side at ${placeOf(at)}: its own material stands all round. Open it up, or make it from two parts`, "own");
            needs.push(ways);
          }
      }
}

/** Every made part of the machine but those of teeth alone. */
export const lookOverMachining = (machine: Pick<Resolved, "parts">): Machining[] => machine.parts.filter((part) => part.kind === "made").map(machiningOf);
