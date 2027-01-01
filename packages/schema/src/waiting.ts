import type { RunEvent, WaitingMessage } from "./ai-run.ts";

/**
 * The messages that wait for Kinora in a chat, in their order, from all of its `events`, also those a rewind took away:
 * what you wrote and she hasn't read is never lost. One leaves the line the moment an event says that she has it, so
 * it is in the line or in the chat, never in both and never in neither.
 */
export function waitingLine(events: readonly RunEvent[]): WaitingMessage[] {
  let line: WaitingMessage[] = [];
  for (const event of events) {
    const read = event.type === "said" ? event.id : event.type === "turn" ? event.waited : undefined;
    if (event.type === "waiting") line = event.messages;
    else if (read !== undefined) line = line.filter(({ id }) => id !== read);
  }
  return line;
}
