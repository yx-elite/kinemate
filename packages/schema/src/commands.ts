import type { Skill } from "./settings.ts";

/**
 * Kinora's commands and your skills, written once for every AI. Type / in the chat's bar and they
 * show: picking one writes its `text` into the bar, and what you send goes to whichever AI runs
 * Kinora as the turn's message (`turnMessage` in `@kinemate/ai`). No AI gets a copy in a format of
 * its own, so none can drift from the others.
 */
export type KinoraCommand = { name: string; about: string; text: string };

/**
 * The built-in commands: `/find`, then the usual next asks, so you need not know how to word them.
 * Kinora asks you what it needs to know for each.
 */
export const KINORA_COMMANDS: readonly KinoraCommand[] = [
  { name: "find", about: "Find what moves", text: "/find " },
  { name: "real", about: "Make it move like the real machine", text: "Make it move like the real machine, with real speeds and times. Ask me what you need to know." },
  { name: "check", about: "Check that the cycle repeats cleanly", text: "Check that the cycle repeats cleanly, and fix every Wrong line." },
  { name: "fill", about: "Fill the machine with pallets or parts", text: "Ask me how many pallets or parts are in the machine at once, and add copies where the others wait." },
  { name: "views", about: "Suggest views of the machine at work", text: "Suggest views that show this machine at work, such as each station and the whole machine." },
  { name: "tour", about: "Suggest a showcase tour", text: "Suggest a showcase tour that shows this machine at work, from the whole machine to each station and back." },
];

/** One of your skills as a command: it finds what moves, with its hint. */
export const skillCommand = (skill: Pick<Skill, "name" | "hint">): KinoraCommand => ({ name: skill.name, about: skill.hint, text: `/find ${skill.hint}` });

/** Splits what you typed into a message: `/find` at the start asks to find what moves, and the rest is a hint. */
export function messageOf(typed: string): { message: string; find: boolean } {
  const command = /^\/find(?:\s+|$)/i.exec(typed.trimStart());
  return command ? { message: typed.trimStart().slice(command[0].length).trim(), find: true } : { message: typed.trim(), find: false };
}
