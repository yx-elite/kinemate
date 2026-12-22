/** "about 1 min left", "about 20 s left" or "almost done": an estimate always says "about". */
export function timeLeft(seconds: number): string {
  if (seconds < 5) return "almost done";
  if (seconds < 60) return `about ${Math.ceil(seconds / 10) * 10} s left`;
  return `about ${Math.round(seconds / 60)} min left`;
}
