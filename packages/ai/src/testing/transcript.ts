// Transcripts: what Kinemate sends a program, and what the program answers, written down once, so a
// test can play the program's side without the program. This file imports nothing but Node itself,
// because the fake program (`fake-program.ts`) loads it with plain Node.

/** The first line of a transcript: what it is a transcript of. */
export type TranscriptHeader = {
  type: "transcript";
  /** The provider, such as "claude-code". */
  provider: string;
  /** How Kinemate talks to it, such as "stream-json" or "acp". */
  protocol: string;
  /** The program's version the transcript was taken from. */
  version: string;
  /** What happens in it, such as "one turn". */
  scenario: string;
  /** Anything a reader should know, such as how it was recorded. */
  note: string;
};

/**
 * One line after the header. `send`: a frame Kinemate must send, in this order. `receive`: a frame
 * the program answers, `afterMs` after the line before. `tool`: the program calls the tool box's tool
 * `name` with `args`, as a program does over MCP, and goes on once it answers. `exit`: the program
 * ends with `status`.
 */
export type TranscriptEntry =
  | { type: "send"; label: string; frame: unknown }
  | { type: "receive"; label: string; frame: unknown; afterMs?: number }
  | { type: "tool"; label: string; name: string; args: Record<string, unknown> }
  | { type: "exit"; status: number };

export type Transcript = { header: TranscriptHeader; entries: TranscriptEntry[] };

/** Stands for any value, as a whole value, or for any text inside a string. */
export const ANY = "<any>";
/** Stands for the folder the test works in, such as the run folder, as a whole value or inside a string. */
export const WORKSPACE = "<workspace>";

/** Reads a transcript: one JSON value per line, the header first. Empty lines are left out. */
export function readTranscript(text: string): Transcript {
  const [header, ...entries] = text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line, at) => {
      try {
        return JSON.parse(line) as { type?: unknown };
      } catch {
        throw new Error(`Line ${at + 1} of the transcript isn't JSON: ${line.slice(0, 200)}`);
      }
    });
  if (header?.type !== "transcript") throw new Error('A transcript starts with a header: {"type":"transcript", ...}.');
  for (const [at, entry] of entries.entries()) {
    if (!["send", "receive", "tool", "exit"].includes(String(entry.type))) throw new Error(`Line ${at + 2} of the transcript has no known type: ${JSON.stringify(entry)}`);
  }
  return { header: header as TranscriptHeader, entries: entries as TranscriptEntry[] };
}

/** A string with placeholders as a pattern: `<any>` is any text, `<workspace>` the folder. */
function pattern(expected: string, workspace: string | undefined): RegExp {
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = expected.split(/(<any>|<workspace>)/).map((part) => {
    if (part === ANY) return "[\\s\\S]*";
    if (part === WORKSPACE) return workspace === undefined ? escape(WORKSPACE) : escape(workspace);
    return escape(part);
  });
  return new RegExp(`^${parts.join("")}$`);
}

/**
 * True when `actual` fits `expected`. Objects must have the same keys, arrays the same length, and
 * every value must fit. `"<any>"` fits any value that is there; inside a string it fits any text.
 * `"<workspace>"` is `workspace`.
 */
export function matchFrame(expected: unknown, actual: unknown, workspace?: string): boolean {
  if (expected === ANY) return actual !== undefined;
  if (typeof expected === "string") return typeof actual === "string" && (expected.includes("<") ? pattern(expected, workspace).test(actual) : expected === actual);
  if (Array.isArray(expected)) return Array.isArray(actual) && actual.length === expected.length && expected.every((value, at) => matchFrame(value, actual[at], workspace));
  if (expected && typeof expected === "object") {
    if (!actual || typeof actual !== "object" || Array.isArray(actual)) return false;
    const keys = Object.keys(expected);
    const has = Object.keys(actual);
    if (keys.length !== has.length || !keys.every((key) => has.includes(key))) return false;
    return keys.every((key) => matchFrame((expected as Record<string, unknown>)[key], (actual as Record<string, unknown>)[key], workspace));
  }
  return expected === actual;
}

/** A receive frame with `<workspace>` filled in, so the program answers with the real folder. */
export function fillFrame(frame: unknown, workspace?: string): unknown {
  if (typeof frame === "string") return workspace === undefined ? frame : frame.split(WORKSPACE).join(workspace);
  if (Array.isArray(frame)) return frame.map((value) => fillFrame(value, workspace));
  if (frame && typeof frame === "object") return Object.fromEntries(Object.entries(frame).map(([key, value]) => [key, fillFrame(value, workspace)]));
  return frame;
}

/** Kinemate sent something the transcript didn't expect. It says where, and what each side was. */
export class TranscriptMismatch extends Error {
  /** The entry it stopped at, counted from 0 after the header. */
  readonly cursor: number;
  readonly label: string;
  readonly expected: unknown;
  readonly actual: unknown;
  constructor(cursor: number, label: string, expected: unknown, actual: unknown) {
    super(`The transcript expected another frame at line ${cursor + 2} ("${label}").\nExpected: ${JSON.stringify(expected)}\nActual:   ${JSON.stringify(actual)}`);
    this.name = "TranscriptMismatch";
    this.cursor = cursor;
    this.label = label;
    this.expected = expected;
    this.actual = actual;
  }
}

/**
 * What happens next in a transcript: frames to answer with (each after its wait), then a stop: wait
 * for Kinemate, call a tool (`tool`), exit with `status`, or the end.
 */
export type Step = { receive: { frame: unknown; afterMs: number }[]; then: "send" | "tool" | "exit" | "end"; status?: number; tool?: { name: string; args: Record<string, unknown> } };

/**
 * Plays the program's side of a transcript. Call `next` for what the program says until it waits,
 * and `send` with each frame Kinemate sent: it throws `TranscriptMismatch` when the frame doesn't
 * fit. `finish` throws when part of the transcript was never used.
 */
export class Replayer {
  private cursor = 0;
  private readonly entries: TranscriptEntry[];
  private readonly workspace?: string;

  constructor(transcript: Transcript, workspace?: string) {
    this.entries = transcript.entries;
    this.workspace = workspace;
  }

  /** The frames the program says now, and whether it then waits for Kinemate, calls a tool, exits or has said all. */
  next(): Step {
    const receive: Step["receive"] = [];
    for (;;) {
      const entry = this.entries[this.cursor];
      if (!entry) return { receive, then: "end" };
      if (entry.type === "send") return { receive, then: "send" };
      this.cursor += 1;
      if (entry.type === "exit") return { receive, then: "exit", status: entry.status };
      if (entry.type === "tool") return { receive, then: "tool", tool: { name: entry.name, args: entry.args } };
      receive.push({ frame: fillFrame(entry.frame, this.workspace), afterMs: entry.afterMs ?? 0 });
    }
  }

  /** Checks a frame Kinemate sent against the next one the transcript expects. */
  send(actual: unknown): void {
    const entry = this.entries[this.cursor];
    if (entry?.type !== "send") throw new TranscriptMismatch(this.cursor, entry && "label" in entry ? entry.label : "(nothing more is sent)", entry && "frame" in entry ? entry.frame : null, actual);
    if (!matchFrame(entry.frame, actual, this.workspace)) throw new TranscriptMismatch(this.cursor, entry.label, entry.frame, actual);
    this.cursor += 1;
  }

  /** How many lines after the header were used, of how many. */
  used(): { used: number; total: number } {
    return { used: this.cursor, total: this.entries.length };
  }

  /** Throws when the transcript wasn't used to its end. */
  finish(): void {
    const entry = this.entries[this.cursor];
    if (!entry) return;
    const label = "label" in entry ? entry.label : `exit ${entry.status}`;
    throw new Error(`The transcript wasn't used to its end: it stopped at line ${this.cursor + 2} ("${label}") of ${this.entries.length + 1}.`);
  }
}
