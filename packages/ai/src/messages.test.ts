import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { MessageBox } from "./messages.ts";
import { scratchFolder } from "./testing/scratch.ts";

const A = { id: "a", text: "It opens to the left." };
const B = { id: "b", text: "The belt is 200 mm/s." };
const C = { id: "c", text: "Leave the door out." };

let folder: string;
let read: string[];
let box: MessageBox;

beforeEach(async () => {
  folder = await scratchFolder();
  read = [];
  box = new MessageBox(folder, (id) => read.push(id));
});

/** Every message that waits unclaimed in the folder, in the order the tool box takes them. */
async function waiting(): Promise<{ file: string; text: string }[]> {
  const files = await readdir(folder);
  const free = files.flatMap((name) => (/^m\d+\.message\.json$/.test(name) && !files.includes(name.replace(".message.json", ".claim")) ? [name.replace(".message.json", "")] : []));
  const inOrder = free.sort((one, other) => Number(one.slice(1)) - Number(other.slice(1)));
  return Promise.all(inOrder.map(async (file) => ({ file, text: (JSON.parse(await readFile(path.join(folder, `${file}.message.json`), "utf8")) as { text: string }).text })));
}

const texts = async () => (await waiting()).map(({ text }) => text);

/** Takes the messages that wait as the tool box does: the claim first, then the receipt once they are in an answer of `tool`. */
async function answers(tool: string, { receipt = true } = {}) {
  for (const { file } of await waiting()) {
    await writeFile(path.join(folder, `${file}.claim`), "", { flag: "wx" });
    if (receipt) await writeFile(path.join(folder, `${file}.receipt.json`), JSON.stringify({ format: 1, tool, at: Date.now() }));
  }
}

describe("the messages on their way to Kinora", () => {
  it("are read once, in their order, when the tool whose answer held them ended well", async () => {
    expect(await box.offer([A, B])).toEqual([]);
    expect(await texts()).toEqual([A.text, B.text]);
    await answers("overview");
    await box.look();
    expect(read).toEqual([]);
    box.ended("overview");
    await box.look();
    await box.look();
    expect(read).toEqual(["a", "b"]);
  });

  it("can be changed, taken back and put in another order until the tool box has them", async () => {
    await box.offer([A, B, C]);
    expect(await box.offer([C, { ...A, text: "It opens to the right." }])).toEqual([]);
    expect(await texts()).toEqual([C.text, "It opens to the right."]);
    expect(await box.offer([])).toEqual([]);
    expect(await texts()).toEqual([]);
    await box.offer([B]);
    expect(await texts()).toEqual([B.text]);
  });

  it("leaves the ones in front where they are when one is added", async () => {
    await box.offer([A]);
    await box.offer([A, B]);
    expect((await waiting()).map(({ file }) => file)).toEqual(["m1", "m2"]);
  });

  it("says which ones can't be changed any more, and never offers one of those a second time", async () => {
    await box.offer([A, B]);
    await answers("overview", { receipt: false });
    expect(await box.offer([{ ...A, text: "No, to the right." }, C])).toEqual(["a", "b"]);
    expect(await texts()).toEqual([C.text]);
    expect(read).toEqual([]);
  });

  it("don't count as read when the program gave up on the call, or another tool ended", async () => {
    await box.offer([A]);
    await answers("ask_engineer");
    await box.look();
    box.ended("overview");
    await box.look();
    expect(read).toEqual([]);
    expect(await box.offer([A])).toEqual(["a"]);
  });

  it("don't count as read by a call that ended before", async () => {
    box.ended("overview");
    await new Promise((resolve) => setTimeout(resolve, 5));
    await box.offer([A]);
    await answers("overview");
    await box.look();
    expect(read).toEqual([]);
  });

  it("are changed one change after the other, and the last one counts", async () => {
    await Promise.all([box.offer([A]), box.offer([A, B]), box.offer([B])]);
    expect(await texts()).toEqual([B.text]);
  });

  it("never come back by an offer that was made before they were read", async () => {
    await box.offer([A]);
    await answers("overview");
    box.ended("overview");
    await box.look();
    await box.offer([A, B]);
    expect(await texts()).toEqual([B.text]);
    expect(read).toEqual(["a"]);
  });

  it("wait for the next look when a receipt is only half there", async () => {
    await box.offer([A]);
    const receipt = path.join(folder, "m1.receipt.json");
    await writeFile(path.join(folder, "m1.claim"), "");
    await writeFile(receipt, "{");
    await box.look();
    await writeFile(receipt, JSON.stringify({ format: 1, tool: "overview", at: Date.now() }));
    box.ended("overview");
    await box.look();
    expect(read).toEqual(["a"]);
  });
});
