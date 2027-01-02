import type { Fault } from "./look-over.ts";
import { placedBox, type Problem, type Resolved } from "./resolve.ts";
import { SMALL } from "./small.ts";

const words = ({ about, text }: Problem) => `${about}: ${text}`;
export const listed = (faults: readonly Problem[]) => faults.map((fault, k) => `${k + 1}. ${words(fault)}`).join("\n");

/** What Kinora heard of her plan in one talk, so each answer holds only what is new: she reads every word of it again with each step. */
export class Told {
  private places = new Map<string, string>();
  private screws = new Map<string, string>();
  private air = "";
  private before = new Set<string>();

  /** Where the bigger parts stand at rest, one line each: those that are new, or stand or end somewhere else than she heard. */
  standing(machine: Resolved): string {
    const range = (from: number, to: number) => `${from.toFixed(0)}..${to.toFixed(0)}`;
    const now = machine.parts
      .filter(({ stock }) => !SMALL.has(stock?.item ?? "") && stock?.item !== "air_fitting")
      .flatMap((part) => part.copies.slice(0, 6).map((copy): [string, string] => {
        const { from, to } = placedBox(part.box, copy.place);
        return [copy.id, `${range(from[0], to[0])}, ${range(from[1], to[1])}, ${range(from[2], to[2])}`];
      }));
    const fresh = now.filter(([id, where]) => this.places.get(id) !== where);
    const all = this.places.size === 0;
    this.places = new Map(now);
    return fresh.length > 0 ? `Where ${all ? "everything stands" : "what is new or moved stands now"} at rest (x, y, z from .. to):\n${fresh.map(([id, where]) => `${id}: ${where}`).join("\n")}` : "";
  }

  /** What the program put in for each new or changed entry of \`screws\`. */
  fastened(machine: Resolved): string {
    const fresh = machine.fastened.filter(({ id, text }) => this.screws.get(id) !== text);
    this.screws = new Map(machine.fastened.map(({ id, text }) => [id, text]));
    return fresh.length > 0 ? `Put in with their holes:\n${listed(fresh.map(({ id, text }) => ({ about: id, text })))}` : "";
  }

  /** The fittings in the air connections of its drives, when they are others than she heard. */
  aired({ aired, parts }: Resolved): string {
    const rows = [...new Set(aired.map(({ drive }) => drive))].map((drive) => {
      const own = aired.filter((one) => one.drive === drive);
      return `${drive}: ${[...new Set(own.map(({ part }) => part))].map((id) => `${own.filter(({ part }) => part === id).length} x ${parts.find((part) => part.id === id)!.name}`).join(", ")}`;
    });
    const all = rows.join("\n");
    const fresh = all !== this.air;
    this.air = all;
    return fresh && all ? `Kinemate put these in the air connections, turned so that their tubes have room. They are no parts of yours:\n${all}` : "";
  }

  /** The faults she hasn't heard in full, and only the names of those still there. */
  faults(faults: readonly Fault[], said: string): string {
    const fresh = faults.filter((fault) => !this.before.has(words(fault)));
    const left = faults.filter((fault) => this.before.has(words(fault)));
    this.before = new Set(faults.map(words));
    return [fresh.length > 0 && `${said}\n${listed(fresh)}`, left.length > 0 && `Still there, as said before: ${[...new Set(left.map(({ check, about }) => `${about} (${check})`))].join(", ")}.`].filter(Boolean).join("\n\n");
  }
}
