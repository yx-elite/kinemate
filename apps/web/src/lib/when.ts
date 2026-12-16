const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A short time, such as "Just now", "5 min ago", "3 h ago", "Yesterday", "Dec 12" or "Dec 12, 2025". */
export function whenText(iso: string, now = Date.now()): string {
  const at = new Date(iso);
  const ago = now - at.getTime();
  if (ago < MINUTE) return "Just now";
  if (ago < HOUR) return `${Math.floor(ago / MINUTE)} min ago`;
  const today = new Date(now);
  if (at.toDateString() === today.toDateString()) return `${Math.floor(ago / HOUR)} h ago`;
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (at.toDateString() === yesterday.toDateString()) return "Yesterday";
  return at.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(at.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }) });
}
