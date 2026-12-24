import { type Said, say, told } from "@kinemate/words";
import type { Skill } from "./settings.ts";

/**
 * Kinora's commands and your skills, written once for every AI. Type / in the chat's bar and they
 * show: picking one writes its `text` into the bar, and what you send goes to whichever AI runs
 * Kinora as the turn's message (`turnMessage` in `@kinemate/ai`). No AI gets a copy in a format of
 * its own, so none can drift from the others.
 */
export type KinoraCommand = { name: string; about: string; text: string };

/** The usual next asks after `/find`, so you need not know how to word them. Kinora asks you what it needs to know for each. */
const ASKS = ["real", "check", "fill", "views", "tour"] as const;

/**
 * The built-in commands: `/find`, then the usual next asks. What each is about and the message it
 * writes are in your language, as you send the message as your own words. So call it when they show.
 */
export const kinoraCommands = (write: (said: Said) => string = told): KinoraCommand[] => [
  { name: "find", about: write(say("chat.find.name")), text: "/find " },
  ...ASKS.map((name) => ({ name, about: write(say(`chat.commands.about.${name}`)), text: write(say(`chat.commands.message.${name}`)) })),
];

/** One of your skills as a command: it finds what moves, with its hint. */
export const skillCommand = (skill: Pick<Skill, "name" | "hint">): KinoraCommand => ({ name: skill.name, about: skill.hint, text: `/find ${skill.hint}` });

/** Splits what you typed into a message: `/find` at the start asks to find what moves, and the rest is a hint. */
export function messageOf(typed: string): { message: string; find: boolean } {
  const command = /^\/find(?:\s+|$)/i.exec(typed.trimStart());
  return command ? { message: typed.trimStart().slice(command[0].length).trim(), find: true } : { message: typed.trim(), find: false };
}
