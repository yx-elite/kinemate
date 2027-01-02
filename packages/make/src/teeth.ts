import type { PlanFeature } from "@kinemate/schema";
import { add, cross, direction, dot, point, type Vec } from "./matrix.ts";
import type { Block, Copy, Joint, Part, Problem, Resolved } from "./resolve.ts";

// Gears, racks, worms with their wheels and ball screws: their sizes worked out from a few numbers, and whether two that
// mesh stand, and turn, as they must. The Python side cuts the teeth from the same numbers.

/** A plan's teeth in numbers. Lengths in mm, angles in degrees. */
export type Teeth = {
  kind: "teeth";
  name: string;
  /** `nut` is a ball screw's, which is bought and has no teeth to see. */
  form: "gear" | "rack" | "worm" | "wheel" | "ball" | "nut";
  at: Vec;
  axis: Vec;
  /** Where its angles start. A rack's teeth look that way. */
  start: Vec;
  width: number;
  module: number;
  count: number;
  /** Over 0 is right-handed. The helix angle, and for a worm and its wheel the lead angle. */
  helix: number;
  shift: number;
  pressure: number;
  /** How much thinner each tooth is than half the pitch, so that two in mesh have a little play. Our own. */
  thinner: number;
  /** The reference diameter, or a ball screw's outer one. 0 for a rack. */
  d: number;
  tip: number;
  root: number;
  /** How far its teeth stand from where they would at 0, in parts of a pitch: set so that two in mesh fit where the plan puts them. */
  phase: number;
  /** How far the thread of a worm or ball screw goes in one turn. */
  lead: number;
  ball: number;
  worm: { count: number; d: number; hand: number } | null;
  quality: string;
  meshes: string | null;
  /** What it turns or is turned by, for its drawing: its name and the distance of the axes, 0 where there is none. */
  mate: { name: string; apart: number } | null;
};
/** Two copies whose teeth are in each other, and how far the joint `drive` goes from one pitch to the next. */
export type Mesh = { pair: [string, string]; drive: string | null; pitch: number };

type Asked = Extract<PlanFeature, { kind: "teeth" }>;
type Work = (expr: string | number) => number;

/** The modules a shop has cutters for: both rows of ISO 54 that are in use. */
const MODULES = [0.5, 0.6, 0.8, 1, 1.125, 1.25, 1.375, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.5, 4, 4.5, 5, 5.5, 6, 7, 8, 9, 10];
const PRESSURE = 20;
const PLAY = 0.025;
/** A tooth this thin at its tip, in modules, would be hard and break. */
const THIN_TIP = 0.25;
const RAD = Math.PI / 180;
const inv = (angle: number) => Math.tan(angle) - angle;
const mod1 = (x: number) => x - Math.floor(x);
/** In words: no more digits than an engineer needs to type the right one. */
const say = (x: number) => String(Number(x.toFixed(4)));

const need = <T>(value: T | undefined, what: string, form: string): T => {
  if (value === undefined) throw new Error(`a ${form} needs its \`${what}\``);
  return value;
};
const over0 = (value: number, what: string) => {
  if (!(value > 0)) throw new Error(`its ${what} must be over 0`);
  return value;
};

/** The teeth a feature asks for, with their sizes, and the blank they are cut from. `mateOf` gives those they name in `meshes`. */
export function teethOf(asked: Asked, n: Work, axisOf: (name: Asked["axis"]) => Vec, mateOf: (name: string) => Teeth): { teeth: Teeth; blank: Block } {
  const { name, form, meshes = null, quality = "8" } = asked;
  const axis = axisOf(asked.axis);
  const at = asked.at.map(n) as Vec;
  const width = over0(n(asked.width), "width");
  const hand = asked.hand === "left" ? -1 : 1;
  const start = form === "rack" ? axisOf(need(asked.out, "out", form)) : axisOf(asked.axis.endsWith("x") ? "+y" : "+x");
  if (Math.abs(dot(start, axis)) > 0.1) throw new Error("`out` must be square to `axis`");
  const base = { kind: "teeth" as const, name, at, axis, start, width, pressure: PRESSURE, phase: 0, lead: 0, ball: 0, worm: null, quality, meshes, mate: null, shift: 0 };
  const round = (teeth: Teeth) => ({ teeth, blank: { shape: "round" as const, at, axis, length: width, d: teeth.tip, bore: 0 } });

  if (form === "ball_screw") {
    const nut = mateOf(need(asked.meshes, "meshes", "ball screw"));
    if (nut.form !== "nut") throw new Error(`it names "${asked.meshes}" in \`meshes\`, which is no ball nut`);
    return round({ ...nut, ...base, lead: nut.lead, ball: nut.ball, form: "ball", root: nut.d - 2 * 0.41 * nut.ball });
  }
  const mate = form === "wheel" ? mateOf(need(asked.meshes, "meshes", form)) : null;
  if (mate && mate.form !== "worm") throw new Error(`it names "${asked.meshes}" in \`meshes\`, which is no worm`);
  const m = asked.module === undefined && mate ? mate.module : n(need(asked.module, "module", form));
  const count = n(need(asked.count, "count", form));
  if (!MODULES.some((one) => Math.abs(one - m) < 1e-6)) throw new Error(`there is no cutter for module ${say(m)}. Take one of ${MODULES.join(", ")}`);
  if (!Number.isInteger(count) || count < 1) throw new Error(`its count ${say(count)} must be a whole number`);
  const sizes = { ...base, form, module: m, count, thinner: PLAY * m, shift: asked.shift === undefined ? 0 : n(asked.shift) };

  if (form === "worm") {
    const d = over0(n(need(asked.d, "d", form)), "d");
    const lean = Math.atan((m * count) / d) / RAD;
    if (count > 6) throw new Error(`a worm has 1 to 6 starts, and not ${count}`);
    if (d < 5 * m) throw new Error(`its reference diameter ${say(d)} leaves too little under the thread: take ${say(8 * m)} or more, such as 10 x its module`);
    return round({ ...sizes, form, shift: 0, helix: hand * lean, d, tip: d + 2 * m, root: d - 2.5 * m, lead: Math.PI * m * count });
  }
  if (mate) {
    if (Math.abs(m - mate.module) > 1e-6) throw new Error(`its module ${say(m)} is not its worm's ${say(mate.module)}`);
    if (asked.hand && hand !== Math.sign(mate.helix)) throw new Error("it must have the same hand as its worm");
    if (count < 20) throw new Error(`a worm's wheel has 20 teeth or more, and not ${count}`);
    const d = m * count;
    if (width > 0.8 * mate.tip) throw new Error(`it is wider than its worm can reach: ${say(width)}, and 0.7 x the worm's tip diameter, ${say(0.7 * mate.tip)}, is usual`);
    // Its ends reach half a module over the tips in the middle, as they close round the worm.
    return round({ ...sizes, form: "wheel", helix: mate.helix, d, tip: d + 2 * m * (1.5 + sizes.shift), root: d - 2 * m * (1.25 - sizes.shift), worm: { count: mate.count, d: mate.d, hand: Math.sign(mate.helix) } });
  }
  const helix = asked.helix === undefined ? 0 : n(asked.helix);
  if (helix < 0 || helix > 45) throw new Error(`its helix angle ${say(helix)} must be 0 to 45 degrees: \`hand\` says which way it goes`);
  if (helix > 0 && !asked.hand) throw new Error("helical teeth need their `hand`");
  const across = m / Math.cos(helix * RAD);
  if (form === "rack") {
    const [long, height] = [count * Math.PI * across, over0(n(need(asked.height, "height", form)), "height")];
    if (height < 3.5 * m) throw new Error(`its height ${say(height)} leaves too little under the teeth: take ${say(4.5 * m)} or more`);
    const [side, far] = [cross(axis, start), add(at, axis, long)];
    const corners = [add(at, side, width / 2), add(add(far, side, -width / 2), start, -height)];
    const [from, to] = [Math.min, Math.max].map((pick) => [0, 1, 2].map((k) => pick(corners[0]![k]!, corners[1]![k]!)) as Vec);
    return { teeth: { ...sizes, form, shift: 0, helix: hand * helix, d: 0, tip: 0, root: 0 }, blank: { shape: "box", from: from!, to: to! } };
  }
  const d = count * across;
  const teeth: Teeth = { ...sizes, form: "gear", helix: hand * helix, d, tip: d + 2 * m * (1 + sizes.shift), root: d - 2 * m * (1.25 - sizes.shift) };
  if (count < 8) throw new Error(`a gear with ${count} teeth is too small to cut: take 12 or more`);
  const turned = Math.atan(Math.tan(PRESSURE * RAD) / Math.cos(helix * RAD));
  const least = (2 * (1 - teeth.shift) * Math.cos(helix * RAD)) / Math.sin(turned) ** 2 / Math.cos(helix * RAD) ** 2;
  // With a few teeth under the sum for no undercut, a shop still cuts it: the tooth only gets a little thinner at its foot.
  if (count < least * 0.8) throw new Error(`${count} teeth get cut too thin at their foot: take ${Math.ceil(least)} or more, or a \`shift\` of ${say(Math.ceil((1 - count / (least / (1 - teeth.shift))) * 100) / 100)}`);
  const top = Math.acos(Math.min(1, (d * Math.cos(turned)) / teeth.tip));
  const wide = teeth.tip * ((Math.PI / 2 + 2 * teeth.shift * Math.tan(PRESSURE * RAD)) / count + inv(turned) - inv(top));
  if (wide < THIN_TIP * m) throw new Error(`with this \`shift\` its teeth come to a point: ${say(Math.max(0, wide))} mm are left at the tip`);
  return round(teeth);
}

/** What two in mesh are like where the plan puts them: the axes, the distance it must be, and where and along what they push. */
type Meeting = { apart: number; must: number; at: Vec; along: Vec; /** What is wrong beside the distance. */ wrong: string | null };
type Stood = { part: Part; copy: Copy; teeth: Teeth; from: Vec; middle: Vec; axis: Vec; start: Vec };

const stand = (part: Part, copy: Copy, teeth: Teeth): Stood => {
  const axis = direction(copy.place, teeth.axis);
  const from = point(copy.place, teeth.at);
  const long = teeth.form === "rack" ? teeth.count * pitchOf(teeth) : teeth.width;
  return { part, copy, teeth, from, axis, middle: add(from, axis, long / 2), start: direction(copy.place, teeth.start) };
};
/** From one tooth to the next, along the way they move. */
const pitchOf = ({ form, module, helix }: Teeth) => (Math.PI * module) / (form === "gear" || form === "rack" ? Math.cos(helix * RAD) : 1);
/** `v` without what goes along `axis`. */
const aside = (v: Vec, axis: Vec) => add(v, axis, -dot(v, axis));
const long = (v: Vec) => Math.hypot(...v);

/** How far the axes of two gears must be from each other, with their profile shifts. */
export function distanceOf(a: Teeth, b: Teeth): number {
  const turned = Math.atan(Math.tan(PRESSURE * RAD) / Math.cos(a.helix * RAD));
  const plain = (a.d + b.d) / 2;
  const sum = a.shift + b.shift;
  if (Math.abs(sum) < 1e-9) return plain;
  const wanted = (2 * Math.tan(PRESSURE * RAD) * sum) / (a.count + b.count) + inv(turned);
  let angle = turned;
  for (let k = 0; k < 30; k++) angle -= (inv(angle) - wanted) / Math.tan(angle) ** 2;
  return (plain * Math.cos(turned)) / Math.cos(angle);
}

const MESH: Partial<Record<Teeth["form"], (a: Stood, b: Stood) => Meeting>> = {
  gear(a, b) {
    const off = aside(add(b.middle, a.middle, -1), a.axis);
    const apart = long(off);
    const way = off.map((x) => x / (apart || 1)) as Vec;
    const [low, high] = [a, b].map((one) => dot(one.middle, a.axis)).sort((x, y) => x - y) as [number, number];
    const shared = Math.min((a.teeth.width + b.teeth.width) / 2 - (high - low), a.teeth.width, b.teeth.width);
    const height = dot(b.middle, a.axis) - dot(a.middle, a.axis);
    const reach = (apart * a.teeth.count) / (a.teeth.count + b.teeth.count);
    const narrow = Math.min(a.teeth.width, b.teeth.width);
    return {
      apart,
      must: distanceOf(a.teeth, b.teeth),
      at: add(add(a.middle, a.axis, height / 2), way, reach),
      along: cross(a.axis, way),
      wrong:
        Math.abs(dot(a.axis, b.axis)) < 0.9999
          ? "their axes are not parallel"
          : Math.abs(a.teeth.helix + b.teeth.helix) > 1e-6
            ? `their helix angles must be the same and their hands opposite, and they are ${handed(a.teeth)} and ${handed(b.teeth)}`
            : shared < 0.75 * narrow
              ? `only ${say(Math.max(0, shared))} of the ${say(narrow)} mm of their width are in mesh`
              : null,
    };
  },
  rack(gear, rack) {
    const pitch = add(rack.from, rack.start, -rack.teeth.module);
    const apart = dot(add(gear.middle, pitch, -1), rack.start);
    const at = add(gear.middle, rack.start, -apart);
    const along = dot(add(at, pitch, -1), rack.axis);
    const beside = Math.abs(dot(add(at, pitch, -1), cross(rack.axis, rack.start)));
    return {
      apart,
      must: gear.teeth.d / 2 + gear.teeth.shift * gear.teeth.module,
      at,
      along: rack.axis,
      wrong:
        Math.abs(dot(gear.axis, cross(rack.axis, rack.start))) < 0.9999
          ? "the gear's axis must be square to the rack, across its teeth"
          : Math.abs(gear.teeth.helix + rack.teeth.helix) > 1e-6
            ? `their helix angles must be the same and their hands opposite, and they are ${handed(gear.teeth)} and ${handed(rack.teeth)}`
            : along < 0 || along > rack.teeth.count * pitchOf(rack.teeth)
              ? "the gear stands beyond the end of the rack"
              : beside > Math.max(gear.teeth.width, rack.teeth.width) / 2
                ? "they stand beside each other"
                : null,
    };
  },
  worm(wheel, worm) {
    const off = aside(add(worm.middle, wheel.middle, -1), worm.axis);
    const height = dot(off, wheel.axis);
    const flat = aside(off, wheel.axis);
    const apart = long(flat);
    const way = flat.map((x) => x / (apart || 1)) as Vec;
    const over = Math.abs(dot(add(wheel.middle, worm.middle, -1), worm.axis));
    return {
      apart,
      must: (worm.teeth.d + wheel.teeth.d) / 2 + wheel.teeth.shift * wheel.teeth.module,
      at: add(wheel.middle, way, wheel.teeth.d / 2),
      along: worm.axis,
      wrong:
        Math.abs(dot(wheel.axis, worm.axis)) > 0.0001
          ? "their axes must be square to each other"
          : Math.abs(height) > 0.05
            ? `the worm's axis must lie in the middle of the wheel's width, and is ${say(Math.abs(height))} mm beside it`
            : over > worm.teeth.width / 2 - worm.teeth.module * 2
              ? "the worm's thread doesn't reach over the wheel"
              : null,
    };
  },
  nut(screw, nut) {
    const along = dot(add(nut.middle, screw.from, -1), screw.axis);
    return {
      apart: long(aside(add(nut.middle, screw.middle, -1), screw.axis)),
      must: 0,
      at: nut.middle,
      along: screw.axis,
      wrong: Math.abs(dot(screw.axis, nut.axis)) < 0.9999 ? "their axes are not the same" : along < nut.teeth.width / 2 || along > screw.teeth.width - nut.teeth.width / 2 ? "the nut runs off the screw's thread" : null,
    };
  },
};
const handed = ({ helix }: Teeth) => (helix ? `${say(Math.abs(helix))} ${helix > 0 ? "right" : "left"}` : "straight");

/** Which kind of meeting two kinds of teeth have, and who comes first in it. */
function meetingOf(a: Stood, b: Stood): Meeting | string {
  const [one, other] = [a.teeth, b.teeth];
  const kinds = `${one.form} ${other.form}`;
  const plan: Record<string, [Teeth["form"], boolean]> = { "gear gear": ["gear", false], "gear rack": ["rack", false], "rack gear": ["rack", true], "wheel worm": ["worm", false], "ball nut": ["nut", false] };
  const found = plan[kinds];
  if (!found) return `a ${one.form} can't mesh with a ${other.form}`;
  if (Math.abs(one.module - other.module) > 1e-6) return `their modules must be the same, and they are ${say(one.module)} and ${say(other.module)}`;
  return MESH[found[0]]!(...((found[1] ? [b, a] : [a, b]) as [Stood, Stood]));
}

/** How far the nearest tooth stands from `at`, along `along`, in parts of a pitch and without the phase, and which way a phase moves it. */
function toothAt({ teeth, from, axis, start, middle }: Stood, { at, along }: Meeting, other: Stood): { off: number; way: number } {
  const arm = add(at, from, -1);
  const side = cross(axis, start);
  if (teeth.form === "rack") return { off: (-dot(arm, side) * Math.tan(teeth.helix * RAD) - dot(arm, axis)) / pitchOf(teeth), way: Math.sign(dot(axis, along)) };
  if (teeth.form === "worm") {
    const to = aside(add(other.middle, from, -1), axis);
    const angle = Math.atan2(dot(to, side), dot(to, start)) / 2 / Math.PI;
    return { off: Math.sign(teeth.helix) * angle * teeth.count - dot(arm, axis) / (teeth.lead / teeth.count), way: Math.sign(dot(axis, along)) };
  }
  const out = aside(arm, axis);
  const angle = Math.atan2(dot(out, side), dot(out, start)) / 2 / Math.PI;
  const height = teeth.form === "wheel" ? 0 : dot(arm, axis);
  const turned = (height * Math.tan(teeth.helix * RAD)) / Math.PI / (teeth.d || 1);
  void middle;
  return { off: (turned - angle) * teeth.count, way: Math.sign(dot(cross(axis, out), along)) };
}

/** How fast each drive pushes the teeth of a copy along `along` at `at`, for each mm or degree of it, and what its own joint does for it. */
function pushes(stood: Stood, { at, along }: Meeting, joints: ReadonlyMap<string, Joint>, heldBy: (copy: Copy) => string | null) {
  const found = new Map<string, number>();
  let own: { joint: Joint; each: number } | null = null;
  for (let joint = joints.get(heldBy(stood.copy) ?? ""); joint; joint = joints.get(joint.on ?? "")) {
    let each = dot(joint.axis, along);
    if (joint.kind === "turn") {
      each = dot(cross(joint.axis, add(at, joint.origin, -1)), along) * RAD;
      const { form, lead, helix } = stood.teeth;
      if (form === "worm" || form === "ball") each -= (Math.sign(helix) * lead * dot(joint.axis, stood.axis) * dot(stood.axis, along)) / 360;
    }
    own ??= { joint, each };
    const drive = joint.follows?.joint ?? joint.id;
    found.set(drive, (found.get(drive) ?? 0) + each * (joint.follows?.ratio ?? 1));
  }
  return { found, own };
}

/** What is wrong with how two in mesh turn, with the ratio that would be right. */
function turning(a: Stood, b: Stood, meeting: Meeting, joints: ReadonlyMap<string, Joint>, heldBy: (copy: Copy) => string | null): { problem: Problem | null; drive: string | null; each: number } {
  const [one, other] = [pushes(a, meeting, joints, heldBy), pushes(b, meeting, joints, heldBy)];
  const drives = [...new Set([...one.found.keys(), ...other.found.keys()])];
  const of = (who: typeof one, drive: string) => who.found.get(drive) ?? 0;
  const wrong = drives.filter((drive) => Math.abs(of(one, drive) - of(other, drive)) > 1e-3 * Math.max(Math.abs(of(one, drive)), Math.abs(of(other, drive)), 1e-9));
  const drive = drives.find((id) => of(one, id) !== 0) ?? null;
  const each = drive ? of(one, drive) : 0;
  if (wrong.length === 0) return { problem: null, drive, each };
  const say2 = (who: typeof one, on: typeof one): string | null => {
    const mine = who.own;
    if (!mine || Math.abs(mine.each) < 1e-9) return null;
    const lead = mine.joint.follows?.joint ?? on.own?.joint.follows?.joint ?? on.own?.joint.id;
    if (!lead || lead === mine.joint.id) return null;
    const rest = of(who, lead) - (mine.joint.follows?.joint === lead ? mine.each * mine.joint.follows.ratio : 0);
    return `"${mine.joint.id}" must follow "${lead}" with a ratio of ${say((of(on, lead) - rest) / mine.each)}${mine.joint.follows ? `, and not ${say(mine.joint.follows.ratio)}` : ""}`;
  };
  const text = one.own?.joint.follows || !other.own?.joint.follows ? (say2(one, other) ?? say2(other, one)) : (say2(other, one) ?? say2(one, other));
  const still = one.own ? b : a;
  return { problem: { about: a.part.id, text: text ? `its teeth run on "${b.part.id}", so ${text}` : `it is in mesh with "${b.part.id}", and only one of the two moves: give "${still.part.id}" a joint that follows`, ...(!text && { open: true as const }) }, drive, each };
}

/** Sets how the teeth of every part stand, so that those in mesh fit into each other, and says which pairs there are and what is wrong with them. */
export function meshThem(machine: Pick<Resolved, "parts" | "joints">, heldBy: (copy: Copy) => string | null): { meshes: Mesh[]; problems: Problem[] } {
  const joints = new Map(machine.joints.map((joint) => [joint.id, joint]));
  const all = machine.parts.flatMap((part) => part.features.flatMap((teeth) => (teeth.kind === "teeth" ? [{ part, teeth, key: `${part.id}.${teeth.name}` }] : [])));
  const known = new Map(all.map((one) => [one.key, one]));
  const named = new Set(all.map(({ teeth }) => teeth.meshes));
  const [meshes, problems]: [Mesh[], Problem[]] = [[], []];
  const done = new Set<string>();
  const set = (one: (typeof all)[number]): void => {
    if (done.has(one.key)) return;
    done.add(one.key);
    const { part, teeth, key } = one;
    const tell = (text: string, open = false) => problems.push({ about: part.id, text: `${teeth.name}: ${text}`, ...(open && { open: true as const }) });
    if (!teeth.meshes) return named.has(key) || teeth.form === "nut" ? undefined : void tell("nothing is in mesh with its teeth. One of the two names the other in `meshes`", true);
    const mate = known.get(teeth.meshes);
    if (!mate) return void tell(`it is in mesh with "${teeth.meshes}", which isn't there`, true);
    set(mate);
    const phases: number[] = [];
    for (const copy of part.copies) {
      const here = stand(part, copy, teeth);
      const met = mate.part.copies.map((other) => stand(mate.part, other, mate.teeth)).map((there) => ({ there, meeting: meetingOf(here, there) }));
      const off = (meeting: Meeting | string) => (typeof meeting === "string" ? Infinity : Math.abs(meeting.apart - meeting.must) + (meeting.wrong ? 1000 : 0));
      const best = met.sort((a, b) => off(a.meeting) - off(b.meeting))[0];
      if (!best) continue;
      const { there, meeting } = best;
      if (typeof meeting === "string") return void tell(`${meeting} ("${teeth.meshes}")`);
      if (meeting.wrong) tell(`it can't mesh with "${teeth.meshes}": ${meeting.wrong}`);
      else if (Math.abs(meeting.apart - meeting.must) > 0.01) tell(`its axis stands ${say(meeting.apart)} from ${mate.teeth.form === "rack" ? "the pitch line" : "the axis"} of "${teeth.meshes}", and ${say(meeting.must)} is right`);
      else {
        const apart = mate.teeth.form === "rack" || teeth.form === "rack" || teeth.form === "ball" ? 0 : Number(meeting.must.toFixed(4));
        const words = (other: Teeth, name: string) => (other.form === "nut" || other.form === "rack" ? name : `${name}, ${other.count} ${other.form === "worm" ? (other.count === 1 ? "start" : "starts") : other.form === "ball" ? "start" : "teeth"}`);
        teeth.mate = { name: words(mate.teeth, mate.part.name), apart };
        mate.teeth.mate ??= { name: words(teeth, part.name), apart };
        const turn = turning(here, there, meeting, joints, heldBy);
        if (turn.problem) problems.push(turn.problem);
        if (teeth.form !== "ball") {
          const [mine, others] = [toothAt(here, meeting, there), toothAt(there, meeting, here)];
          // A tooth of one stands in the middle of a space of the other.
          phases.push(mod1(mine.way * (others.way * (others.off + mate.teeth.phase) + 0.5) - mine.off));
          meshes.push({ pair: [copy.id, there.copy.id], drive: turn.drive, pitch: turn.each ? pitchOf(teeth) / Math.abs(turn.each) : 0 });
        }
      }
    }
    const [first, ...others] = phases;
    if (first === undefined) return;
    teeth.phase = Number(first.toFixed(6));
    if (others.some((other) => Math.abs(mod1(other - first + 0.5) - 0.5) > 0.01)) tell("its copies would need their teeth in different places to fit: make each a part of its own, or turn one a little with `turn`");
  };
  all.forEach(set);
  return { meshes, problems };
}
