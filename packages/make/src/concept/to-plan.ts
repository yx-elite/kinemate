import { AXES, type ConceptIdea, type MakePlan, type PlanJoint, type PlanStep } from "@kinemate/schema";
import { dot } from "../matrix.ts";
import { AXIS } from "../resolve.ts";
import type { Resolved } from "../resolve.ts";
import { type Mechanism, mechanismOf, short } from "./mechanism.ts";

/** How far a joint may differ from the idea's, in mm or degrees, and its axis, as the sine of the angle. */
const [OFF, SAME_WAY] = [0.5, 0.02];

/**
 * What the layout takes over from the idea, as the first data of its plan: the sizes, what moves and how far, and the cycle. The parts
 * come later: a joint waits for the part with the id of the body it moves. A cylinder that swings becomes the three joints it is made
 * of, so its barrel and its rod move as they will on the machine.
 */
export function planOf(idea: ConceptIdea, plan: MakePlan): MakePlan {
  const { mechanism } = mechanismOf(idea);
  if (!mechanism) return plan;
  const joints = idea.joints.flatMap((joint): PlanJoint[] => {
    const solved = mechanism.joints.find(({ id }) => id === joint.id)!;
    const axis = AXES.find((name) => dot(AXIS[name], solved.axis) > 0.9999);
    const follows = joint.follows && { follows: joint.follows };
    const pinned = joint.pin && { pin: { port: "pin", to: joint.pin.to } };
    const drive = joint.drive ? `${joint.drive.by}${joint.drive.n && joint.drive.n > 1 ? ` x ${joint.drive.n}` : ""}` : joint.pin || !joint.follows ? "moved by the pin" : `moved by ${joint.follows.joint}`;
    const own: PlanJoint = { id: joint.id, name: joint.name, kind: joint.kind, part: joint.moves, ...(axis && { axis }), from: joint.from, to: joint.to, ...follows, ...pinned, drive };
    if (joint.kind !== "turn" || solved.drive?.by !== "cylinder") return [own];
    const stroke = lengthAt(solved);
    const [barrel, rod] = [`${joint.id}_barrel`, `${joint.id}_rod`];
    const reach = Math.ceil(Math.max(...stroke.map(Math.abs))) + 1;
    return [
      { ...own, drive: barrel },
      { id: `${barrel}_turn`, name: `${joint.name}: cylinder swings`, kind: "turn", part: barrel, ...(axis && { axis }), from: -90, to: 90, drive: "moved by the pin" },
      { id: `${rod}_way`, name: `${joint.name}: rod`, kind: "slide", part: rod, from: -reach, to: reach, pin: { port: "tip", to: joint.moves }, drive: barrel },
    ];
  });
  return { ...plan, purpose: idea.how.slice(0, 300), sizes: idea.sizes, derived: idea.derived ?? [], joints, cycle: stepsOf(idea, mechanism), sums: idea.sums ?? [] };
}

/** How much longer or shorter the cylinder of a lever is at the ends of its way than at rest. */
function lengthAt(joint: Mechanism["joints"][number]): [number, number] {
  const { from, to } = joint.drive!;
  const long = (degrees: number) => {
    const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    const arm = to!.map((x, k) => x - joint.origin[k]!);
    const u = joint.axis;
    const along = arm.reduce((sum, x, k) => sum + x * u[k]!, 0);
    const side = [u[1] * arm[2]! - u[2] * arm[1]!, u[2] * arm[0]! - u[0] * arm[2]!, u[0] * arm[1]! - u[1] * arm[0]!];
    return Math.hypot(...[0, 1, 2].map((k) => joint.origin[k]! + arm[k]! * c + side[k]! * s + u[k]! * along * (1 - c) - from![k]!));
  };
  return [long(joint.from) - long(0), long(joint.to) - long(0)];
}

/** The cycle as the plan writes it: each step after the last one of those before it. */
function stepsOf(idea: ConceptIdea, mechanism: Mechanism): PlanStep[] {
  const id = (k: number) => `step_${k + 1}`;
  return idea.cycle.map((step, k) => {
    const first = (at: number): number => (at > 0 && idea.cycle[at]!.beside ? first(at - 1) : at);
    const from = first(k);
    const ends = mechanism.acts.slice(0, from).map(({ start, time }) => start + time);
    const when = { ...(from < k ? { with: id(from) } : from > 0 && { after: id(ends.lastIndexOf(Math.max(...ends))) }), time: step.time, why: "From the concept" };
    return "joint" in step ? { id: id(k), joint: step.joint, to: step.to, ...when } : { id: id(k), hold: step.hold, by: step.by, ...when };
  });
}

/** What the machine does another way than the idea the engineer chose, with the sizes it has now: a stroke may be made longer later. */
export function strayed(machine: Pick<Resolved, "joints" | "sizes">, idea: ConceptIdea): { about: string; text: string }[] {
  const { mechanism } = mechanismOf(idea, Object.fromEntries(idea.sizes.flatMap(({ name }) => (machine.sizes[name] === undefined ? [] : [[name, machine.sizes[name]]]))));
  return (mechanism?.joints ?? []).flatMap((joint) => {
    const now = machine.joints.find(({ id }) => id === joint.id);
    const wrong = !now
      ? "is missing"
      : now.kind !== joint.kind
        ? `is a ${now.kind} now, and was a ${joint.kind}`
        : Math.abs(Math.abs(dot(now.axis, joint.axis)) - 1) > SAME_WAY
          ? "goes another way than in the concept"
          : joint.drive && Math.abs(now.to - now.from - (joint.to - joint.from)) > OFF
            ? `goes ${short(now.to - now.from)} now, and ${short(joint.to - joint.from)} in the concept`
            : null;
    return wrong ? [{ about: joint.id, text: `the movement "${joint.name}" of the concept ${wrong}` }] : [];
  });
}
