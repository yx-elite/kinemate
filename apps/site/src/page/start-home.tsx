"use client";
import { useEffect } from "react";
import { startAi } from "../sections/ai/ai.ts";
import { startCompare } from "../sections/compare/compare.ts";
import { startCorner } from "../sections/corner/corner.ts";
import { startDownload } from "../sections/download/download.ts";
import { startFacts } from "../sections/facts/facts.ts";
import { startPlayer } from "../sections/film/player.ts";
import { startHero } from "../sections/hero/hero.ts";
import { startLeaves } from "../sections/leaves/leaves.ts";
import { startLook } from "../sections/look/look.ts";
import { startMotion } from "../sections/motion/motion.ts";
import { startScaleBand } from "../sections/scale-band/scale-band.ts";
import { startShare } from "../sections/share/share.ts";
import { $, $$ } from "../shared/dom.ts";
import { watchPower } from "../shared/power.ts";
import { picturesNear } from "../shared/heavy.ts";
import { startNumbers } from "../shared/section/number.ts";
import type { LaterWords } from "./later-words.ts";
import { startPage } from "./start-page.ts";

/** Starts the moving parts of the home page, from its top to its foot. */
export function StartHome({ words }: { words: LaterWords }) {
  useEffect(
    () =>
      startPage(() => {
        watchPower();
        const next = startHero(words.hero, words.timeline);
        startPlayer(words.film);
        startMotion($("#motion"), words.motion, words.timeline);
        startAi($("#ai"));
        startLook($("#look"));
        startCompare($("#compare"), words.compare);
        startShare($("#share"), words.share);
        startFacts($("#facts"));
        startDownload($("#download"));
        startLeaves();
        for (const section of $$("main > section")) picturesNear(section);
        startNumbers();
        startScaleBand();
        startCorner(next, words.corner, words.hero.pressAgain);
      }),
    [words],
  );
  return null;
}
