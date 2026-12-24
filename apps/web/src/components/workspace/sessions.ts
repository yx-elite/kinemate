import type { HistoryEvent } from "@kinemate/schema";

/** One row of the history: something that happened, or the end of a stretch of building with when it began (`since`). */
export type HistoryRow = HistoryEvent & { since?: string };

/**
 * The events, newest first, with each "started building" joined to the "stopped building" that ended it, so one stretch of
 * work is one row, where it ended. A start with no end stays: someone still builds, or a teammate took over. So does an end
 * whose start is on an older page.
 */
export function joinSessions(events: readonly HistoryEvent[]): HistoryRow[] {
  const rows: HistoryRow[] = [];
  /** The end of each builder's newest stretch whose start is still to come. */
  const ends = new Map<string, HistoryRow>();
  for (const event of events) {
    const builder = `${event.by.user}@${event.by.computer}`;
    const end = ends.get(builder);
    if (event.kind === "build" && end) {
      end.since = event.at;
      ends.delete(builder);
      continue;
    }
    const row: HistoryRow = { ...event };
    rows.push(row);
    // A take-over starts a stretch too, but it says who it was taken from, so it keeps its own row.
    if (event.kind === "stop") ends.set(builder, row);
    else if (event.kind === "take-over") ends.delete(builder);
  }
  return rows;
}
