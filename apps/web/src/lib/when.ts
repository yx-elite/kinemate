import { dateText, rangeText, t } from "@kinemate/words";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A short time, such as "Just now", "5 min ago", "3 h ago", "Yesterday", "Dec 12" or "Dec 12, 2025". */
export function whenText(iso: string, now = Date.now()): string {
  const at = new Date(iso);
  const ago = now - at.getTime();
  if (ago < MINUTE) return t("when.justNow");
  if (ago < HOUR) return t("when.minutesAgo", { minutes: Math.floor(ago / MINUTE) });
  return isDay(at, new Date(now)) ? t("when.hoursAgo", { hours: Math.floor(ago / HOUR) }) : dayText(iso, now);
}

const isDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** The day of a time on this computer's clock: "Today", "Yesterday", then the date, such as "12 Dec" or "12 Dec 2025". */
function dayText(iso: string, now = Date.now()): string {
  const at = new Date(iso);
  const today = new Date(now);
  if (isDay(at, today)) return t("when.today");
  if (isDay(at, new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1))) return t("when.yesterday");
  return dateText(at, { day: "numeric", month: "short", year: at.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}

const TIME = { hour: "numeric", minute: "2-digit" } as const;

/** The time of day, such as "9:45 AM", as version rows show it. */
export const timeText = (iso: string) => dateText(iso, TIME);

/** From one time to another on the same day, such as "8:42 – 9:06 AM", or only the end of a stretch that began on an earlier day. */
export const stretchText = (from: string, to: string) =>
  dayText(from) === dayText(to) ? rangeText(from, to, TIME) : timeText(to);

/** How long something took, such as "24 min", "2 h" or "1 h 5 min". */
export function howLong(from: string, to: string): string {
  const minutes = Math.round((Date.parse(to) - Date.parse(from)) / MINUTE);
  if (minutes < 1) return t("when.lessThanMinute");
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  if (hours === 0) return t("when.minutes", { minutes });
  return rest === 0 ? t("when.hours", { hours }) : t("when.hoursMinutes", { hours, minutes: rest });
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
