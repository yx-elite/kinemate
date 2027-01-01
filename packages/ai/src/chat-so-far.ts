import type { Group, Proposal, RunEvent, SessionTotal } from "@kinemate/schema";
import { cycleText } from "./timeline-text.ts";

/** The newest turns that go in whole. Each older one gets one line. */
const WHOLE_TURNS = 3;
/** The most characters of Kinora's words kept from one whole turn: the end, where it concludes. */
const WORDS_PER_TURN = 1500;
/** The most tool uses named from one whole turn. */
const TOOLS_PER_TURN = 8;
/** The most characters of Kinora's words on an older turn's one line. */
const WORDS_PER_LINE = 200;
/** The chat so far never goes past this many characters, about 4,000 tokens: the oldest lines go first. */
const MOST = 16_000;

/** What the engineer sent, and the events of the run that answered it. */
export type Turn = { message: string; find: boolean; events: RunEvent[] };

/**
 * A chat's events, split into its turns. A chat file from before turns has no `turn` event: its
 * events belong to `first`, the head's hint.
 */
export function turnsOf(events: readonly RunEvent[], first: { message: string; find: boolean }): Turn[] {
  const turns: Turn[] = [];
  for (const event of events) {
    if (event.type === "turn") turns.push({ message: event.message, find: event.find, events: [] });
    else (turns.at(-1) ?? turns[turns.push({ ...first, events: [] }) - 1]).events.push(event);
  }
  return turns;
}

/**
 * The chat's Claude Code session, which the next turn resumes, and what it cost so far when Claude
 * Code last said so. Undefined before a run started one.
 */
export function sessionOf(events: readonly RunEvent[]): { id: string; total?: SessionTotal } | undefined {
  const last = events.findLast((event) => event.type === "session");
  if (last?.type !== "session") return undefined;
  const counted = events.findLast((event) => event.type === "session" && event.id === last.id && event.total !== undefined);
  const total = counted?.type === "session" ? counted.total : undefined;
  return { id: last.id, ...(total && { total }) };
}

/**
 * The chat so far, as short text, for a turn that can't resume the chat's Claude Code session,
 * such as when its file is gone or after a rewind: it starts a new session from this. The newest
 * turns go in whole: what the engineer sent, what Kinora looked at, asked and said, and what it
 * handed in. Older turns get one line each.
 */
export function chatSoFar(turns: readonly Turn[], proposals: ReadonlyMap<string, Proposal>): string {
  const lines = turns.map((turn, at) => (at >= turns.length - WHOLE_TURNS ? whole(turn, proposals) : oneLine(turn)));
  while (lines.length > 1 && lines.join("\n\n").length > MOST) lines.shift();
  return lines.join("\n\n");
}

const asked = ({ message, find }: Pick<Turn, "message" | "find">) => {
  const said = message.trim();
  return find ? `Find what moves${said ? `. ${said}` : "."}` : said;
};

/** What the engineer wrote while this turn went on, and Kinora read in it. */
const askedLater = (turn: Turn) => turn.events.flatMap((event) => (event.type === "said" ? [asked(event)] : []));

const wordsOf = (turn: Turn) =>
  turn.events
    .flatMap((event) => (event.type === "text" && event.text.trim() ? [event.text.trim()] : []))
    .join(" ")
    .replace(/\s+/g, " ");

function whole(turn: Turn, proposals: ReadonlyMap<string, Proposal>): string {
  const lines = [`Engineer: ${asked(turn)}`, ...askedLater(turn).map((said) => `Engineer, while you worked: ${said}`)];
  const tools = turn.events.flatMap((event) => (event.type === "tool" ? [event.words] : []));
  if (tools.length > 0) {
    const more = tools.length - TOOLS_PER_TURN;
    lines.push(`You: ${tools.slice(0, TOOLS_PER_TURN).join("; ")}${more > 0 ? `; and ${more} more` : ""}.`);
  }
  const questions = new Map<string, string>();
  for (const event of turn.events) {
    if (event.type === "question") questions.set(event.id, event.question);
    if (event.type === "answer" && questions.has(event.id)) {
      lines.push(`You asked: ${questions.get(event.id)} Engineer: ${event.answer ?? "no answer, so you went with your best evidence."}`);
    }
  }
  const words = wordsOf(turn);
  if (words) lines.push(`You said: ${words.length > WORDS_PER_TURN ? `…${words.slice(-WORDS_PER_TURN)}` : words}`);
  for (const event of turn.events) {
    if (event.type !== "proposal") continue;
    const proposal = proposals.get(event.proposal);
    lines.push(proposal ? `You handed in proposal ${event.proposal}: ${proposalText(proposal)}` : `You handed in proposal ${event.proposal}.`);
  }
  const end = turn.events.findLast((event) => event.type === "end");
  if (end?.type === "end" && end.end !== "done") lines.push(`(This turn ended early: ${end.end}.)`);
  return lines.join("\n");
}

function oneLine(turn: Turn): string {
  const words = wordsOf(turn);
  const handedIn = turn.events.some((event) => event.type === "proposal");
  const said = words ? ` You said: ${words.length > WORDS_PER_LINE ? `${words.slice(0, WORDS_PER_LINE)}…` : words}` : "";
  return `Engineer: ${[asked(turn), ...askedLater(turn)].join(" Then: ")}${said}${handedIn ? " You handed in a proposal." : ""}`;
}

/**
 * The module's newest saved proposal, for a run whose chat doesn't hold it: what moves belongs to
 * the module, not to one chat, so a new chat knows it too. Its cycle is left out: the timeline
 * block says what plays now, which the engineer may have changed.
 */
export function savedProposal(id: string, proposal: Proposal): string {
  return `What moves in this machine, from the module's newest saved proposal ${id}: ${proposalText(proposal, false)}`;
}

const vector = (values: readonly number[]) => `[${values.map((value) => Math.round(value * 100) / 100).join(", ")}]`;
const count = (parts: readonly string[]) => `${parts.length} part${parts.length === 1 ? "" : "s"}`;

function groupText(group: Group): string {
  const head = `${group.name} (${group.id})`;
  if (group.kind === "carried") {
    const copies = group.copies?.length ? `, with copies ${group.copies.map((copy) => `${copy.id} at ${copy.at}`).join(", ")}` : "";
    return `${head} carried on ${group.on ?? "the ground"}${copies}, ${count(group.parts)}`;
  }
  const unit = group.kind === "slide" ? "mm" : "degrees";
  const how = group.kind === "slide" ? `slides along ${vector(group.axis)}` : `turns about ${vector(group.axis)} through ${vector(group.origin)}`;
  const turning = group.kind === "turn" ? `${group.spins ? ", spins" : ""}${group.drivenBy ? `, turns with ${group.drivenBy.belt} (pulley ${group.drivenBy.diameter} mm)` : ""}` : "";
  const more = `${group.on === undefined ? "" : `, mounted on ${group.on}`}${group.carries ? `, ${group.carries.way ?? "lifts"} what it meets from ${group.carries.from} ${unit}` : ""}${group.startsAt === undefined ? "" : `, starts the cycle at ${group.startsAt}`}${group.pinnedTo ? `, pinned to ${group.pinnedTo.group} at ${vector(group.pinnedTo.at)}` : ""}${turning}`;
  return `${head} ${how}, ${group.travel} ${unit}, drawn at ${group.modelledAt}${more}, ${count(group.parts)}`;
}

/** A proposal in one paragraph: every belt, group and station, and, with `cycle`, every step of its draft cycle. */
function proposalText(proposal: Proposal, cycle = true): string {
  const belts = proposal.belts.map((belt) => `${belt.name} (${belt.id}) runs ${vector(belt.direction)}${belt.speed === undefined ? "" : ` at ${belt.speed} mm/s`}, top at ${belt.surface} mm, ${count(belt.parts)}`);
  const stations = proposal.stations.map((station) => `${station.name} at ${vector(station.at)}`);
  const steps = cycle ? [`cycle: ${cycleText(proposal) || "none"}`] : [];
  return [`belts: ${belts.join("; ") || "none"}`, `groups: ${proposal.groups.map(groupText).join("; ") || "none"}`, `stations: ${stations.join("; ") || "none"}`, ...steps].join(". ") + ".";
}
