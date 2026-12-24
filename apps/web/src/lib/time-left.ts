import { t } from "@kinemate/words";

/** "about 1 min left", "about 20 s left" or "almost done": an estimate always says "about". */
export function timeLeft(seconds: number): string {
  if (seconds < 5) return t("when.left.almostDone");
  if (seconds < 60) return t("when.left.seconds", { seconds: Math.ceil(seconds / 10) * 10 });
  return t("when.left.minutes", { minutes: Math.round(seconds / 60) });
}
