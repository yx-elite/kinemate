import { numberText } from "./numbers.ts";
import { t } from "./t.ts";

/** A move's profile in words: its name, or for one of your own how much of the move each ramp takes, and how soft they are. */
export function profileText(profile: "air" | "smooth" | "even" | { speedUp: number; slowDown: number; soft?: number }, decimals = 0): string {
  if (typeof profile === "string") return t(`chat.changed.profiles.${profile}`);
  const share = (of: number) => numberText(of * 100, decimals);
  const own = { up: share(profile.speedUp), down: share(profile.slowDown) };
  return profile.soft ? t("ai.approved.ownSoftProfile", { ...own, soft: share(profile.soft) }) : t("ai.approved.ownProfile", own);
}
