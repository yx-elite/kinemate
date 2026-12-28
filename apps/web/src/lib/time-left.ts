import { t } from "@kinemate/words";

/** Whole hours and minutes, rounded to 5 min from an hour up so a guess never looks exact. */
function hoursAndMinutes(seconds: number, roundHours = true): { hours: number; minutes: number } {
  const totalMinutes = roundHours && seconds >= 3600 ? Math.round(seconds / 300) * 5 : Math.round(seconds / 60);
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

/** "about 1 h 40 min left", "about 12 min left", "about 20 s left" or "almost done". */
export function timeLeft(seconds: number): string {
  if (seconds < 5) return t("when.left.almostDone");
  if (seconds < 60) return t("when.left.seconds", { seconds: Math.ceil(seconds / 10) * 10 });
  if (seconds < 3600) return t("when.left.minutes", { minutes: Math.round(seconds / 60) });
  const { hours, minutes } = hoursAndMinutes(seconds);
  return minutes === 0 ? t("when.left.hours", { hours }) : t("when.left.hoursMinutes", { hours, minutes });
}

/** "about 1 h 40 min", "about 4 min" or "about 30 s": a rough total time before work starts. */
export function approxTime(seconds: number): string {
  if (seconds < 60) return t("when.aboutSeconds", { seconds: Math.max(10, Math.ceil(seconds / 10) * 10) });
  if (seconds < 3600) return t("when.about", { time: t("when.minutes", { minutes: Math.round(seconds / 60) }) });
  const { hours, minutes } = hoursAndMinutes(seconds);
  const time = minutes === 0 ? t("when.hours", { hours }) : t("when.hoursMinutes", { hours, minutes });
  return t("when.about", { time });
}

/** Elapsed time for the stop confirmation: "42 min", "1 h 10 min" or "25 s". */
export function spentTime(seconds: number): string {
  if (seconds < 60) return t("when.seconds", { seconds: Math.max(1, Math.round(seconds)) });
  if (seconds < 3600) return t("when.minutes", { minutes: Math.round(seconds / 60) });
  const { hours, minutes } = hoursAndMinutes(seconds, false);
  return minutes === 0 ? t("when.hours", { hours }) : t("when.hoursMinutes", { hours, minutes });
}
