"use client";

import { type KinoraSign, KinoraSigns } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { z } from "zod";
import { cn } from "cn";
import { DOTS, PulseDot } from "@/components/status-dot";
import { Tip } from "@/components/tip";
import { Wave } from "@/components/wave";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { onRunChanged } from "@/lib/module-signals";
import { sharedPoll } from "@/lib/shared-poll";
import { tabKey, tabOf } from "@/lib/tabs";

/** The one that needs you most comes first: it stands for several machines, such as those of a workspace. */
const ORDER: KinoraSign[] = ["ask", "bad", "done", "work"];

// Short questions that never wait at the helper, so they take no connection from what a page follows (`followNews`).
// While Kinora works somewhere it asks more often, and at once when something happens in the run this window follows.
const polled = sharedPoll({ read: readSigns, every: (signs) => (signs?.some(({ sign }) => sign === "work" || sign === "ask") ? 2_000 : 5_000), gap: 400 });

/** Whether it says how a run ended, which shows only until you look at the machine. */
const isOver = ({ sign }: { sign: KinoraSign }) => sign === "done" || sign === "bad";

/**
 * Reads the signs. When Kinora is done or stopped on the machine this window shows, you see it there, so the helper is told
 * and no window shows it any more. Told with every read until the sign is gone, and never by a hidden window, where you saw nothing.
 */
async function readSigns(): Promise<KinoraSigns> {
  const signs = await api.get("ai/signs", KinoraSigns);
  const here = document.hidden ? null : tabOf(location.pathname);
  const seen = signs.find((one) => tabKey(one) === here && isOver(one));
  if (seen) void api.post(moduleApi(seen.workspace, seen.module, "ai/looked"), z.null(), {}).then(polled.ask, () => undefined);
  return signs;
}

/** A module by its ids. */
type Place = { workspace: string; module: string };

/** What Kinora does on each machine of this computer. Gives the sign that matters most of those `which` picks, or none. The machine you look at is never done or stopped: you see it there. */
export function useKinoraSigns(): (which: (place: Place) => boolean) => KinoraSign | undefined {
  const signs = polled.useValue() ?? [];
  const here = tabOf(usePathname());
  const shown = signs.filter((one) => tabKey(one) !== here || !isOver(one));
  return (which) => ORDER.find((sign) => shown.some((one) => one.sign === sign && which(one)));
}

/** Reads the signs on every page, and at once when you go to another machine, as you see there how Kinora's run ended. Drawn once, above the pages. */
export function LooksAtMachine() {
  polled.useValue();
  const here = tabOf(usePathname());
  useEffect(() => onRunChanged(polled.ask), []);
  useEffect(() => polled.ask(), [here]);
  return null;
}

/** What a sign says, in words. */
export const signWords = (sign: KinoraSign) => t(`shell.sign.${sign}`);
/** `words`, with what the sign says after them. */
export const withSign = (words: string, sign: KinoraSign | undefined) => (sign ? t("shell.signOf", { of: words, sign: signWords(sign) }) : words);

const Drawn = ({ sign }: { sign: KinoraSign }) => (sign === "work" ? <Wave /> : sign === "ask" ? <PulseDot state="busy" className="size-2" /> : <span className={cn("size-2 rounded-full", DOTS[sign === "done" ? "ok" : "bad"])} />);

/** The sign of a machine, 16 px. Its place is there with no sign too, so nothing beside it moves when one comes or goes. */
export function SignSlot({ sign, className }: { sign: KinoraSign | undefined; className?: string }) {
  if (!sign) return <span aria-hidden className={cn("sign", className)} />;
  return (
    <Tip label={signWords(sign)}>
      {/* An empty title keeps the browser's own tooltip of the row under it away. */}
      <span role="img" aria-label={signWords(sign)} title="" className={cn("sign", className)}>
        <Drawn sign={sign} />
      </span>
    </Tip>
  );
}

/** The sign in the corner of an icon, such as a workspace's in the shut sidebar. Its link says it in words. */
export const SignCorner = ({ sign }: { sign: KinoraSign | undefined }) =>
  sign && (
    <span aria-hidden data-sign={sign} className="sign-corner">
      <span className="sign">
        <Drawn sign={sign} />
      </span>
    </span>
  );
