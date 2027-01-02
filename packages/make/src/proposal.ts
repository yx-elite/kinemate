import { type CycleStep, GROUND, type Group, Proposal } from "@kinemate/schema";
import type { Hold, Joint, Resolved, Step } from "./resolve.ts";

/** An id as the motion writes it: the plan's own may hold "_", which the motion doesn't know. */
const idOf = (id: string) => id.replaceAll("_", "-");
const stepOf = (id: string) => `step-${idOf(id)}`.slice(0, 40);
const rounded = (value: number) => Number(value.toFixed(3));

/** A ratio such as 1 / 36 is never exact, so many turns of its leader end a hair past the limit. */
const within = (value: number, { from, to }: Joint) => Math.min(to, Math.max(from, value));

/** The plan's joints and its cycle as a motion draft of the finished module. `pathOf` gives the path of each copy in the STEP file. */
export function proposalOf(machine: Resolved, pathOf: (copy: string) => string): Proposal {
  const joints = machine.joints.filter((joint) => joint.moves.length > 0);
  const copies = new Map(machine.parts.flatMap((part) => part.copies.map((copy) => [copy.id, copy])));
  const held = new Set(machine.holds.flatMap((hold) => hold.things));
  const thingOf = (id: string) => idOf(machine.parts.some((part) => part.id === copies.get(id)?.part && part.copies.length > 1) ? id.replace("#", "-") : id.split("#")[0]!);
  /** What has a copy as the cycle starts: a part that changes hands, a joint, or nothing that moves. */
  const holderOf = (id: string | null): string | undefined => {
    const copy = copies.get(id ?? "");
    return !copy ? undefined : held.has(copy.id) ? thingOf(copy.id) : copy.joint ? idOf(copy.joint) : holderOf(copy.on);
  };
  const things = [...held].map((id): Group => {
    const copy = copies.get(id)!;
    const on = holderOf(copy.on);
    return { id: thingOf(id), name: machine.parts.find((part) => part.id === copy.part)!.name, parts: [...copies.keys()].filter((other) => holderOf(other) === thingOf(id)).map(pathOf), evidence: "From the plan: the cycle takes it and lets it go", sure: "high", kind: "carried", ...(on && { on }) };
  });
  const moving = joints.map((joint): Group => {
    const shared = {
      id: idOf(joint.id),
      name: joint.name,
      // What changes hands is a group of its own, with all that sits on it.
      parts: joint.moves.filter((copy) => holderOf(copy) === idOf(joint.id)).map(pathOf),
      evidence: `From the plan: ${joint.drive}`,
      sure: "high" as const,
      axis: joint.axis,
      travel: rounded(joint.to - joint.from),
      modelledAt: rounded(-joint.from),
      ...(joint.pin && { pinnedTo: { group: idOf(joint.pin.joint), at: joint.pin.at.map(rounded) } }),
      ...(joint.on && joints.some(({ id }) => id === joint.on) && { on: idOf(joint.on) }),
    };
    return (joint.kind === "slide" ? { ...shared, kind: "slide" } : { ...shared, kind: "turn", origin: joint.origin.map(rounded) }) as Group;
  });
  const followers = new Map<string, Joint[]>();
  for (const joint of joints) if (joint.follows) followers.set(joint.follows.joint, [...(followers.get(joint.follows.joint) ?? []), joint]);
  const startOf = (step: Step | Hold) => {
    const wait = step.wait > 0 ? { wait: step.wait } : {};
    return step.after ? { after: stepOf(step.after), ...wait } : step.with ? { with: stepOf(step.with), ...wait } : { first: true as const, ...wait };
  };
  /** Steps that wait for one where several things change hands wait for the first of them: all start and end together. */
  const passes = machine.holds.flatMap((hold) =>
    hold.things.map((thing, k) => ({ at: hold.start, step: { id: k === 0 ? stepOf(hold.id) : `${stepOf(hold.id)}-${k + 1}`, do: "pass", thing: thingOf(thing), to: holderOf(hold.by) ?? GROUND, time: hold.time, start: k === 0 ? startOf(hold) : { with: stepOf(hold.id) }, why: hold.why } satisfies CycleStep })),
  );
  const moves = machine.steps.flatMap((step) => {
    const leader = joints.find(({ id }) => id === step.joint);
    if (!leader) return [];
    const id = stepOf(step.id);
    const rest = { do: "move" as const, time: step.time, why: step.why, profile: "smooth" as const };
    return [
      { at: step.start, step: { ...rest, id, group: idOf(step.joint), to: rounded(step.to - leader.from), start: startOf(step) } satisfies CycleStep },
      ...(followers.get(step.joint) ?? []).map((joint) => ({ at: step.start, step: { ...rest, id: `${id}-${idOf(joint.id)}`.slice(0, 40), group: idOf(joint.id), to: rounded(within(step.to * joint.follows!.ratio, joint) - joint.from), start: { with: id } } satisfies CycleStep })),
    ];
  });
  const cycle = [...moves, ...passes].sort((a, b) => a.at - b.at).map(({ step }) => step);
  return Proposal.parse({ belts: [], groups: [...moving, ...things], stations: [], cycle });
}
