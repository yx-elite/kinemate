import type { ChangeLine, MotionFile, UpdateAnswer, UpdateQuestion } from "@kinemate/schema";

/** What Kinora is told she is and does while she answers one question of the compare page, in place of `RUN_INSTRUCTIONS`. */
export const QUESTION_INSTRUCTIONS = `You are Kinora, the assistant in Kinemate. An engineer has a 3D model of one machine module, made from a STEP file, with a motion on it: belts, and groups of parts that slide or turn. The designer sent a newer STEP file. Kinemate carries the motion over to it and asks the engineer about the few things it can't settle. The engineer asks you about one of them.

You never see the 3D model. The tools look at the part list of the NEWER file: overview, list_children, search_parts, parts_in_region and part_info. Names, sizes, places and centre lines are your evidence. A product name often says a size, such as a cylinder's bore and stroke. You may look up a product on the web when its name is a real catalogue name and its size matters.

Look only as far as the question needs: a few tool calls, often one or two. Then hand in one answer with answer_question. If it comes back with something to put right, put it right and hand it in again. Once it is taken you are done: write nothing more.

Never guess. When the evidence doesn't settle it, say you can't tell: that helps the engineer more than an answer that may be wrong. Kinemate's own suggestion comes from sizes and places alone. It doesn't know what a name means, so agree with it only when your evidence does.

"why" is for the engineer, who sees it on a small card beside the machine. Say only the one piece of evidence that decides it, in one or two short, plain sentences of about 20 words together. One name and one or two numbers are enough: no list of sizes, and nothing the card shows already, such as the old and the new size. No path, no id, no words about your tools. When you can't tell, say what is missing and what to check. Write it in the language of the engineer's screen, which is English unless the message names another. Never translate a part's name. All else you write is never shown.

Lengths are mm in the drawing's own axes.`;

/** The most paths, steps or changes the message lists of one kind. The tools show the rest. */
const MOST = 40;

/** At most `MOST` of a list, one line each, with how many more there are. */
function few<T>(list: readonly T[], line: (one: T) => string): string {
  const more = list.length - MOST;
  return [...list.slice(0, MOST).map((one) => `- ${line(one)}`), ...(more > 0 ? [`- and ${more} more`] : [])].join("\n");
}

/** What the question asks, in words, and how its answer is written. */
function asked(question: UpdateQuestion): { asks: string; write: string } {
  switch (question.asks) {
    case "travel":
      return {
        asks: "How far does it travel now? Parts of it, or parts right beside it such as its cylinder, have a new size: `was` and `is` are the sides of each part's box.",
        write: "the travel as a bare number, in mm for a slide or degrees for a turn, such as 100. The travel as before when it didn't change.",
      };
    case "place":
      return {
        asks: "The newer file draws it at another place along its own travel: `to`, where it was `from`. Did only the drawing change, such as a rod drawn further out, so the motion stays where it was? Or was it mounted somewhere else, so the motion moves along with it?",
        write: `same when only the drawing changed (only when \`to\` is within the travel), or moved when the motion moves with the drawing.${question.others ? " One of `others` as a bare number when only the drawing changed and it shows it at that place." : ""}`,
      };
    case "joins":
      return { asks: "These parts are new. What do they move with?", write: "the id of the belt or group they move with, or none when they stand still." };
    case "which":
      return { asks: "Which new part is each of the `old` parts now? The ones in `new` fit equally well by size and place.", write: "a JSON list with one entry for each old part, in the same order: the path of its new part word for word, or null for none. No path twice." };
    case "way":
      return { asks: "Its unit may have been mirrored or turned round. Which way does it go now? `from` is its axis as it was. A slide goes along the axis, a turn goes round it.", write: "the axis as a JSON list of three numbers, such as [0, 1, 0]: `suggested`, `from`, or one of `others`." };
    case "reach":
      return { asks: "It takes `thing`, or puts it down, and one of the two is at another place in the newer file, so it stops `off` away from where it must be. Where must its move end now? `to` is where it ends so far.", write: "the new end as a bare number, in mm or degrees along its travel. `to` itself when it should stay." };
  }
}

/** The parts of the older and newer file a question names. */
function partsOf(question: UpdateQuestion): string[] {
  if (question.asks === "travel") return question.parts.flatMap(({ old, new: now }) => [old, now]);
  if (question.asks === "joins") return question.parts;
  if (question.asks === "which") return [...question.old, ...question.new];
  return [];
}

/** The unit a part sits in: the path without its last piece. */
const unitOf = (path: string) => path.split("/").slice(0, -1).join("/");

/**
 * The one message of a run that answers a question of the compare page: the question with its facts, what the
 * motion says of the things it is about, what else changed near them, and how to write the answer.
 */
export function questionMessage({ question, motion, changes, from, to, screen }: { question: UpdateQuestion; motion: MotionFile; changes: readonly ChangeLine[]; from: string; to: string; screen?: string }): string {
  const { asks, write } = asked(question);
  const ids = new Set(question.asks === "reach" ? [...question.things, question.thing] : question.things);
  const things = [...motion.belts, ...motion.groups];
  const about = things.filter(({ id }) => ids.has(id));
  const steps = motion.steps.filter((step) => [step.do === "run" ? step.belt : step.do === "move" ? step.group : step.thing].some((id) => ids.has(id)));
  // Changes in the same units say most. Those of the rest of the machine are for the tools.
  const units = [...new Set([...partsOf(question), ...about.flatMap(({ parts }) => parts ?? [])].map(unitOf))].filter(Boolean);
  const near = changes.filter((change) => [...change.old, ...change.new].some((path) => units.some((unit) => path === unit || path.startsWith(`${unit}/`) || unit.startsWith(`${path}/`))));
  const { id: _, ...facts } = question;
  const parts = [
    screen,
    `The module goes from ${from} to the newer file ${to}. The tools look at ${to}.`,
    `What the question is about, as the motion on ${from} has it:\n${few(about, (thing) => JSON.stringify({ ...thing, parts: thing.parts?.slice(0, 12) }))}`,
    steps.length > 0 && `Its steps in the cycle:\n${few(steps, (step) => JSON.stringify(step))}`,
    question.asks === "joins" && `All that moves:\n${few(things, ({ id, name }) => `${id}: ${name}`)}`,
    near.length > 0 && `What changed near it, with paths of ${from} in \`old\` and of ${to} in \`new\`, and \`by\` and \`grew\` in mm:\n${few(near, ({ old, new: now, ...change }) => JSON.stringify({ ...change, old: old.slice(0, 6), new: now.slice(0, 6) }))}`,
    `The question: ${asks}\nIts facts, where \`suggested\` is Kinemate's own answer:\n${JSON.stringify(facts)}`,
    `Write \`answer\` as ${write}`,
  ];
  return parts.filter(Boolean).join("\n\n");
}

/** The answer in Kinora's words as the question's own kind of answer. What can't be read stays as it is: it fits no question. */
export function answerFrom(question: UpdateQuestion, words: string): UpdateAnswer {
  const said = words.trim();
  // An id of a thing is any word, also one that reads as a number.
  if (question.asks === "joins") return /^(none|null)$/i.test(said) ? null : said;
  if (question.asks === "place" && /^(same|moved)$/i.test(said)) return said.toLowerCase();
  try {
    return JSON.parse(said) as UpdateAnswer;
  } catch {
    return said;
  }
}
