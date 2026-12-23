const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A short time, such as "Just now", "5 min ago", "3 h ago", "Yesterday", "Dec 12" or "Dec 12, 2025". */
export function whenText(iso: string, now = Date.now()): string {
  const at = new Date(iso);
  const ago = now - at.getTime();
  if (ago < MINUTE) return "Just now";
  if (ago < HOUR) return `${Math.floor(ago / MINUTE)} min ago`;
  return isDay(at, new Date(now)) ? `${Math.floor(ago / HOUR)} h ago` : dayText(iso, now);
}

const isDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** The day of a time on this computer's clock: "Today", "Yesterday", then the date, such as "12 Dec" or "12 Dec 2025". */
function dayText(iso: string, now = Date.now()): string {
  const at = new Date(iso);
  const today = new Date(now);
  if (isDay(at, today)) return "Today";
  if (isDay(at, new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1))) return "Yesterday";
  return at.toLocaleDateString(undefined, { day: "numeric", month: "short", year: at.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

/** The time of day, such as "9:45 AM", as version rows show it. */
export const timeText = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** From one time to another on the same day, such as "8:42 – 9:06 AM", or only the end of a stretch that began on an earlier day. */
export const stretchText = (from: string, to: string) =>
  dayText(from) === dayText(to) ? new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).formatRange(new Date(from), new Date(to)) : timeText(to);

/** How long something took, such as "24 min", "2 h" or "1 h 5 min". */
export function howLong(from: string, to: string): string {
  const minutes = Math.round((Date.parse(to) - Date.parse(from)) / MINUTE);
  if (minutes < 1) return "less than a minute";
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return [hours > 0 && `${hours} h`, rest > 0 && `${rest} min`].filter(Boolean).join(" ");
}

/** Things in the order given, split by the day of their time (`at`), each day named by `dayText`. */
export function byDay<Item>(items: readonly Item[], at: (item: Item) => string): { day: string; items: Item[] }[] {
  const days: { day: string; items: Item[] }[] = [];
  for (const item of items) {
    const day = dayText(at(item));
    if (days.at(-1)?.day === day) days.at(-1)!.items.push(item);
    else days.push({ day, items: [item] });
  }
  return days;
}
