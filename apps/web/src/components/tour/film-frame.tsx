"use client";

import type { TourLook } from "@kinemate/schema";
import type { Frame } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { CSSProperties, ReactNode, Ref } from "react";
import { Button } from "@/components/ui/button";
import { CalloutWords, CaptionWords, CinemaWords } from "./tour-words";

/** What the film says over a shot: its number in the tour, its title and words, and the look they show in. */
export type FilmWords = { id: string; n: number; title: string; words?: string; look: TourLook };

/** The place of the film's picture on the stage, as the style of `FilmFrame`: set straight on it as the frame glides. */
export const frameStyle = ({ left, top, width, height }: Frame) => ({ "--film-left": `${left}px`, "--film-top": `${top}px`, "--film-width": `${width}px`, "--film-height": `${height}px` });

const [LEFT, TOP, RIGHT, BOTTOM] = ["var(--film-left)", "var(--film-top)", "calc(var(--film-left) + var(--film-width))", "calc(var(--film-top) + var(--film-height))"];
/** The whole stage but the film's picture. */
const ROUND = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${LEFT} ${TOP}, ${RIGHT} ${TOP}, ${RIGHT} ${BOTTOM}, ${LEFT} ${BOTTOM}, ${LEFT} ${TOP})`;
const PICTURE: CSSProperties = { left: LEFT, top: TOP, width: "var(--film-width)", height: "var(--film-height)" };

/**
 * The film's picture on the stage: a hairline round it, the scene round that dimmed, and the shot's words
 * in it as the tour shows them. Where no shot is, the picture is dark and says so, with a way to add one
 * when `onAddShot` is given. The `children` stand at the top of the picture, in its middle. Its place is `frameStyle`, and `--film-dark` how dark a fade makes the picture.
 */
export function FilmFrame({ words, gap, onAddShot, children, ref }: { words: FilmWords | null; gap: boolean; onAddShot?: () => void; children?: ReactNode; ref: Ref<HTMLDivElement> }) {
  return (
    <motion.div ref={ref} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="absolute inset-0">
      {/* Dark over a dark background too, whatever the theme, as the cards on it are. */}
      <div aria-hidden style={{ clipPath: ROUND }} className="absolute inset-0 bg-app/66 dark:bg-carbon/66 in-data-[tone=dark]:bg-carbon/66" />
      <div role="group" aria-label={t("tour.cameraView")} style={PICTURE} className="@container-[size]/tour absolute outline outline-foreground/30 in-data-[tone=dark]:outline-paper/30">
        <div aria-hidden style={{ opacity: "var(--film-dark, 0)" }} className="absolute inset-0 bg-carbon" />
        {words && <Words {...words} />}
        <AnimatePresence>
          {gap && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-carbon/75 text-sm font-medium text-paper">
              {t("tour.noShot")}
              {onAddShot && (
                <Button variant="raised" size="sm" onClick={onAddShot} className="pointer-events-auto pl-2">
                  <Plus size={16} />
                  {t("tour.addShot")}
                </Button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        {children && <div className="on-stage pointer-events-auto absolute inset-x-0 top-3 mx-auto w-fit">{children}</div>}
      </div>
    </motion.div>
  );
}

/** The words of the film as the tour shows them, without its bars. */
function Words({ look, n, ...said }: FilmWords) {
  if (look === "cinema") return <CinemaWords {...said} />;
  if (look === "callout") return <CalloutWords {...said} />;
  return (
    <div className="absolute inset-x-0 bottom-0 bg-carbon">
      <CaptionWords {...said} n={n} />
    </div>
  );
}
