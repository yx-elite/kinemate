import { readFileSync } from "node:fs";
import { mkdir, mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Proposal } from "@kinemate/schema";
import { partList, realRunFolder, testMachine } from "./real-machine.ts";

// The shared chat: one Kinora turn on the test conveyor that every provider plays the same way, in the
// contract (`contract.ts`). Kinora looks at the machine and its stoppers, asks the engineer which way
// they move, hands in what moves, and says it did. Every adapter must turn it into the same tool rows,
// the same question card, the same proposal and the same kind of usage line, with the same calls
// reaching the real tool box. The proposal is the one a real Claude run handed in, which scored 12/12.

/** One call of a tool box tool, by its own name, with its input. */
export type ToolboxCall = { name: string; args: Record<string, unknown> };

const proposal = JSON.parse(readFileSync(new URL("../../test/shared-chat/conveyor-proposal.json", import.meta.url), "utf8")) as Record<string, unknown>;

/** The question the shared chat asks, and the answer the engineer gives. */
const question = { question: "Which way do the stoppers move to stop a pallet?", options: ["Up", "Down"] };

export const SHARED_CHAT = {
  /** The tool box's tools Kinora calls, in this order. */
  calls: [
    { name: "overview", args: {} },
    { name: "search_parts", args: { text: "Stopper" } },
    { name: "ask_engineer", args: question },
    { name: "submit_proposal", args: { proposal } },
  ] satisfies ToolboxCall[],
  /** The rows the chat shows for them. */
  rows: ["Looking at the whole machine", 'Searching for "Stopper"', "Asking you a question", "Submitting the detected motion"],
  question,
  answer: "Up",
  proposal: Proposal.parse(proposal),
  /** What Kinora says at the end. */
  said: "Handed in: two belts, three stoppers, the pop-up and six pallets.",
};

let built: Promise<{ tree: string; parts: string }> | undefined;

/**
 * The test conveyor's part list, built once per test process as the helper builds it, in a folder
 * of its own that the system cleans up. Takes a few seconds.
 */
export function conveyorPartList(): Promise<{ tree: string; parts: string }> {
  built ??= (async () => {
    const folder = await mkdtemp(path.join(os.tmpdir(), "km-test-conveyor-"));
    const machine = await testMachine("conveyor", folder);
    return partList(machine.step, folder);
  })();
  return built;
}

/** A run folder on the test conveyor in `folder`, as the app gives a module with nothing saved yet. Gives the folder. */
export async function writeConveyorRunFolder(folder: string): Promise<string> {
  await mkdir(folder, { recursive: true });
  await realRunFolder(folder, await conveyorPartList(), "y");
  return folder;
}
