import { MotionFile, type UpdateAnswers, type UpdateQuestion } from "@kinemate/schema";
import { after, jointMove, movedPoint, shift } from "@kinemate/schema/moves";
import { expect, test } from "vitest";
import { keepWork } from "./keep-work.ts";
import { matchParts } from "./match-parts.ts";
import type { Point } from "./part-tree.ts";
import { known } from "./test-cell.ts";
import { block, listOf, type Placed } from "./test-parts.ts";
import { cases, type Done, hasSimpler, machine, redrawn, told, type Unit, wentBy } from "./test-units.ts";

/** The door the unit is on, if any, beside it. It goes `by` with its hinge post, which says nothing of the unit. */
type Door = { by: Point };
const POST: Placed = { path: "Cell/Hinge Post:1", shape: block([40, 40, 800], { name: "Hinge Post" }), at: [-365, 600, 300] };
const door = ["Sheet", "Rib", "Box", "Cover", "Foot"].map((name, at): Placed => ({ path: `Cell/Door (SUB):1/${name}:1`, shape: block([700 - at * 90, 30 + at * 5, 500 - at * 60], { name, lean: [3 + at, 2, 1] }), at: [at * 40, 600 + at * 20, 300 + at * 30] }));

/** The questions of an update, and whether the motion then takes every part of the thing where it must be, at the start, in the middle and at the end of its travel. */
function updated({ pieces, group }: Unit, done: Done, rest: Placed[], on?: Door) {
  const [before, now] = [listOf([...machine, ...(on ? [POST, ...door] : []), ...pieces]), listOf([...rest, ...(on ? [POST, ...door].map((part) => ({ ...part, at: movedPoint(shift(on.by), part.at) as Point })) : []), ...redrawn({ pieces, group, bare: false }, done)])];
  const match = matchParts(before, now);
  const motion = MotionFile.parse({ format: 1, belts: [], stations: [], steps: [], groups: on ? [{ ...known, id: "door", name: "Door", kind: "turn", parts: [...door, ...pieces.filter(({ role }) => role !== "own")].map(({ path }) => path), axis: [0, 0, 1], origin: [-365, 600, 0], travel: 120, modelledAt: 0 }, { ...group, on: "door" }] : [group] });
  const boxOf = (list: typeof now, path: string) => list.parts.find((part) => part.path === path)!.box;
  const middle = ([low, high]: ReturnType<typeof boxOf>) => low.map((value, axis) => (value + high[axis]!) / 2) as Point;
  return (answers: UpdateAnswers) => {
    const kept = keepWork({ match, before, after: now, up: "z" }, { motion, look: { format: 1 }, placement: { format: 1, up: "z" } }, answers);
    const is = MotionFile.parse(kept.machine.motion).groups.at(-1) as typeof group;
    const right = pieces.every(({ path, role, at }) =>
      role !== "own" || [0, 0.5, 1].every((share) => {
        const [must, does] = [movedPoint(after(wentBy(done), jointMove(group, share * group.travel)), at), movedPoint(jointMove(is, share * is.travel), middle(boxOf(now, path)))];
        return must.every((value, axis) => Math.abs(value - does[axis]!) < 0.1);
      }),
    );
    return { questions: kept.questions, right, same: match.parts.every(({ old }) => machine.some(({ path }) => path === old)) };
  };
}

/** The answers someone can pick on the card of a question. */
const offered = (question: UpdateQuestion): UpdateAnswers[string][] =>
  question.asks === "way" ? [question.suggested, question.from, ...(question.others ?? [])] : question.asks === "place" ? (question.suggested === "moved" ? ["moved"] : ["same", "moved", ...(question.others ?? [])]) : [question.suggested];

/** Whether some of the answers a person can pick, one question after the other, make the motion right. */
function canBeRight(update: ReturnType<typeof updated>, answers: UpdateAnswers = {}): boolean {
  const { questions, right } = update(answers);
  const open = questions.find(({ id }) => !(id in answers));
  return open ? offered(open).some((answer) => canBeRight(update, { ...answers, [open.id]: answer })) : right;
}

/** The first ones, and those that a run of the first 30,000 once found wrong: a part mirrored in its place, another sub-assembly that went as the unit did, and (2399) an arm that keeps its way on the other side of its column. */
const SEEDS = [...Array(200).keys(), 2399, 5703, 5825, 10750, 19986, 24072, 24658, 25382];

/** What comes out wrong with nobody asked, what no answer makes right, and what is asked for nothing. */
function wrongs(seeds: Iterable<number>, on?: Door) {
  const [silent, noAnswer, needless]: string[][] = [[], [], []];
  for (const one of cases(seeds)) {
    const { unit, done, rest } = one;
    const update = updated(unit, done, rest, on);
    const { questions, right, same } = update({});
    const plain = done.how === "still";
    // Nothing changed for a unit that is where it was, or went as one.
    if (plain && done.along === 0 && (questions.length > 0 || !right)) needless!.push(`${told(one)} ${questions.map(({ id }) => id).join(" ")}`);
    // A thing whose parts show their sides, and that is only drawn elsewhere, still goes the way it went.
    const showsIt = unit.pieces.some(({ role, shape }) => role === "own" && shape.lean[0] !== 0 && shape.lean[1] !== 0);
    if (plain && showsIt && questions.some(({ asks }) => asks === "way")) needless!.push(told(one));
    if (same || (right && questions.length > 0) || (!right && hasSimpler(unit, done))) continue;
    if (questions.length === 0 && !right) silent!.push(told(one));
    else if (!canBeRight(update)) noAnswer!.push(`${told(one)} ${JSON.stringify(questions)}`);
  }
  return { silent, noAnswer, needless };
}
const NONE = { silent: [], noAnswer: [], needless: [] };

test("whatever a designer did to a unit, its motion is right, or a question offers the right answer", { timeout: 30_000 }, () => {
  expect(wrongs(SEEDS)).toEqual(NONE);
});

test("the same of a unit on a door that stayed, or went another way", { timeout: 30_000 }, () => {
  for (const by of [[0, 0, 0], [-45, 15, 0]] as Point[]) expect([by, wrongs(Array(25).keys(), { by })]).toEqual([by, NONE]);
});
