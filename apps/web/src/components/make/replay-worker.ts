import { type ReplayJob, workOutReplay } from "./replay-work";

// Works a replay out beside the page, one answer after the other.
addEventListener("message", ({ data }: MessageEvent<ReplayJob>) => {
  for (const answer of workOutReplay(data)) postMessage(answer);
});
