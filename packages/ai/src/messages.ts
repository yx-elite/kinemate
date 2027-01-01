import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { ToolboxReceipt } from "@kinemate/schema";

/**
 * How what the engineer writes while Kinora works reaches her, as each program's capabilities say it:
 *
 * - `next-answer`: in the next answer of the tool box, whatever program runs. The program needs to know nothing of it.
 * - `next-turn`: not before the turn is over, such as in a recorded run, where no AI reads anything.
 *
 * A program's own way to take a message in the middle of a turn would be one more word here.
 */
export type MessageWay = "next-answer" | "next-turn";

/** A message for the tool box to hand over: the helper's id of it, and the words the AI gets. */
export type Offer = { id: string; text: string };

/** One message in the run folder. `taken`: the tool box has it. `out`: it went into an answer of `tool`, at `at`. */
type Sent = Offer & { file: string; taken?: boolean; out?: ToolboxReceipt };

/**
 * The messages that wait in the folder of one run for the tool box's next answer. Each is one file, and whoever makes
 * its claim file first has it: the tool box to hand it over, or this side to take it back. Making a new file is one
 * step on every system, so a message is never both read and edited.
 *
 * A message is read (`onRead`) only once it is sure that the AI got it: the tool box says which answer it went out in, and
 * after that the program told that this very tool ended well. A call the program gave up on, or a run that is stopped
 * in between, leaves it unread, and it stays the helper's.
 */
export class MessageBox {
  private readonly folder: string;
  private readonly onRead: (id: string) => void;
  private sent: Sent[] = [];
  private made = 0;
  /** The ids of those the AI got. An offer that was on its way meanwhile must not bring one back. */
  private readonly read = new Set<string>();
  /** When a tool of the tool box last ended well, by its name. */
  private readonly endedWell = new Map<string, number>();
  /** One thing at a time: what was offered last is what is offered. */
  private turn: Promise<unknown> = Promise.resolve();

  constructor(folder: string, onRead: (id: string) => void) {
    this.folder = folder;
    this.onRead = onRead;
  }

  /**
   * Makes `wanted` the messages that wait, in this order: one that waits and isn't in it is taken back. Gives the ids of
   * the messages the tool box has already, which can't be changed any more.
   */
  offer(wanted: readonly Offer[]): Promise<string[]> {
    const offered = this.turn.then(async () => {
      const has = (id: string) => this.sent.some((message) => message.id === id);
      const taken = () => this.sent.flatMap((message) => (message.taken ? [message.id] : []));
      const left = wanted.filter(({ id }) => !this.read.has(id) && !taken().includes(id));
      const waits = this.sent.filter((message) => !message.taken);
      const changed = waits.findIndex((message, at) => message.id !== left[at]?.id || message.text !== left[at]?.text);
      // Everything from the first change on is taken back and offered again, so the numbers keep the order.
      for (const message of changed < 0 ? [] : waits.slice(changed)) {
        if (await this.claim(message.file)) this.sent = this.sent.filter((other) => other !== message);
        else message.taken = true;
      }
      for (const offer of left) if (!has(offer.id)) await this.write(offer);
      return taken();
    });
    this.turn = offered.catch(() => {});
    return offered;
  }

  /** Hears that a tool of the tool box ended well, so the program has its answer. */
  ended(tool: string): void {
    this.endedWell.set(tool, Date.now());
  }

  /** Looks for messages that went out, among the `files` of the folder, and tells of each the AI got since. */
  async look(files?: readonly string[]): Promise<void> {
    if (this.sent.length === 0) return;
    const there = new Set(files ?? (await readdir(this.folder).catch(() => [])));
    for (const message of this.sent) {
      const receipt = `${message.file}.receipt.json`;
      if (message.out || !there.has(receipt)) continue;
      // One that can't be read now, such as while a virus scanner holds it, is read at the next look.
      message.out = await readFile(path.join(this.folder, receipt), "utf8").then((text) => ToolboxReceipt.parse(JSON.parse(text))).catch(() => undefined);
      if (message.out) message.taken = true;
    }
    const read = this.sent.filter(({ out }) => out && (this.endedWell.get(out.tool) ?? 0) >= out.at);
    this.sent = this.sent.filter((message) => !read.includes(message));
    for (const { id } of read) this.read.add(id);
    for (const { id } of read) this.onRead(id);
  }

  private async claim(file: string): Promise<boolean> {
    try {
      await writeFile(path.join(this.folder, `${file}.claim`), "", { flag: "wx" });
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw error;
    }
  }

  private async write(offer: Offer): Promise<void> {
    const file = `m${++this.made}`;
    const target = path.join(this.folder, `${file}.message.json`);
    await writeFile(`${target}.tmp`, JSON.stringify({ format: 1, text: offer.text }));
    await rename(`${target}.tmp`, target);
    this.sent.push({ ...offer, file });
  }
}
