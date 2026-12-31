"use client";

import { Popover } from "@base-ui/react/popover";
import type { GuideStep } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { usePathname } from "next/navigation";
import { useEffect, useEffectEvent, useState } from "react";
import { cn } from "cn";
import { useSavedChoices } from "@/components/saved-choices";
import { goesOn, lessonNow, onGuidePage, stepNow, stepsOf, STOPS, withDone } from "./guide-steps";

const LOOK_EVERY_MS = 200;
/** On the thing the guide points at: the ring round it (`guide.css`). */
const RINGED = "data-guide-on";

/** Every dialog, and the drawers of a phone, stand in one of these. What opens inside it, such as a menu or another dialog, is in it too. */
const DIALOG = '[data-slot="dialog-portal"]:has([role="dialog"][data-open])';
const MENU = '[data-slot="popover-content"][data-open], [data-slot="dropdown-menu-content"][data-open]';

type Shown = { step: GuideStep; at: number; element: HTMLElement; /** Over the page and its menus, unless a menu is open that the place is not in. */ layer: string };

/**
 * The first place of the step that is on the page now, and can be seen. A place that comes after another waits until you `were` there.
 * While a dialog is open only a place in it counts, in the front one if there are several.
 */
function placeOf(step: GuideStep, were: readonly string[]): Shown | null {
  const dialog = [...document.querySelectorAll(DIALOG)].at(-1);
  for (const [at, stop] of STOPS[step].entries()) {
    if (were.includes(stop.at) || (stop.after && !were.includes(stop.after))) continue;
    for (const element of document.querySelectorAll<HTMLElement>(`[data-guide="${stop.at}"]`)) {
      if (dialog && !dialog.contains(element)) continue;
      const box = element.getBoundingClientRect();
      if (box.width > 0 && element.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true }) && !element.closest("[inert]")) {
        const menus = [...document.querySelectorAll(MENU)];
        const covered = menus.length > 0 && !menus.some((menu) => menu.contains(element));
        // A dialog and its menus share one layer, so there is no room for the card between them.
        return { step, at, element, layer: !covered ? "z-60" : dialog ? "invisible" : "z-49" };
      }
    }
  }
  return null;
}

/**
 * The guide's small card beside the next button, with a ring round that button. It looks at the page itself, a few times a
 * second, for the things marked with `data-guide`, so no screen has to know about the guide. It never takes the focus or a click
 * from what is under it. It is away while a dialog is open that its place is not in, and stands under an open menu.
 */
export function GuideCard() {
  const { choices, choose } = useSavedChoices();
  const { guide } = choices;
  const pathname = usePathname();
  const step = guide && !guide.hidden && onGuidePage(guide, pathname) ? stepNow(guide) : undefined;
  const [found, setFound] = useState<Shown | null>(null);
  const shown = found && found.step === step ? found : null;
  /** The places of this step you went on from. */
  const [were, setWere] = useState<{ step?: GuideStep; at: readonly string[] }>({ at: [] });
  if (were.step !== step) setWere({ step, at: [] });

  const look = useEffectEvent(() => {
    const next = step ? placeOf(step, were.at) : null;
    if (next?.element !== found?.element || next?.at !== found?.at || next?.step !== found?.step || next?.layer !== found?.layer) setFound(next);
  });
  useEffect(() => {
    if (!step) return;
    const timer = setInterval(() => look(), LOOK_EVERY_MS);
    // A dialog or a menu that opens joins the end of the page. Seen at once, the card is gone before it has faded in.
    const opens = new MutationObserver(() => look());
    opens.observe(document.body, { childList: true });
    return () => {
      clearInterval(timer);
      opens.disconnect();
    };
  }, [step]);

  const stop = shown && STOPS[shown.step][shown.at]!;
  const element = shown?.element;
  const ringed = stop && !stop.plain ? element : undefined;
  useEffect(() => {
    ringed?.setAttribute(RINGED, "");
    return () => ringed?.removeAttribute(RINGED);
  }, [ringed]);

  const next = step && stop && goesOn(step, stop);
  const goOn = () => stop && setWere({ step, at: [...were.at, stop.at] });
  const finish = (skipped = false) => guide && step && void choose({ guide: withDone(guide, step, skipped) });
  const click = useEffectEvent(() => (stop?.ends ? finish() : goOn()));
  const hears = stop?.ends || next;
  useEffect(() => {
    if (!hears || !element) return;
    const hear = () => click();
    element.addEventListener("click", hear);
    return () => element.removeEventListener("click", hear);
  }, [hears, element]);

  if (!guide || !step || !stop) return null;
  const steps = stepsOf(guide);
  const now = steps.indexOf(step);
  const lesson = lessonNow(guide);
  return (
    <Popover.Root open modal={false}>
      <Popover.Portal>
        <Popover.Positioner key={`${step}:${shown?.at}`} anchor={element} side={stop.side} sideOffset={stop.plain ? 12 : 14} collisionPadding={12} arrowPadding={14} className={shown.layer}>
          <Popover.Popup initialFocus={false} finalFocus={false} role="region" aria-label={t("guide.name")} className="guide-card pops">
            {!stop.plain && <Popover.Arrow className="guide-arrow" />}
            {!lesson && (
              <div aria-hidden className="mb-2.5 flex gap-1">
                {steps.map((each, at) => (
                  <span key={each} className={cn("guide-bar", (guide.done.includes(each) || at === now) && "guide-bar-on")} />
                ))}
              </div>
            )}
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[13px] font-semibold">{t(`guide.names.${step}`)}</p>
              <span className="guide-quiet shrink-0 text-xs tabular-nums">{lesson ? t("guide.lesson") : t("guide.progress", { done: now + 1, all: steps.length })}</span>
            </div>
            <p aria-live="polite" className="guide-text">
              <Bold text={stop.text(guide)} />
            </p>
            <div className="mt-2.5 -mb-1 flex justify-between">
              <button type="button" className="guide-act -ml-2" onClick={() => void choose({ guide: lesson ? { ...guide, now: undefined } : { ...guide, hidden: true } })}>
                {t(lesson ? "guide.close" : "guide.hide")}
              </button>
              {(!lesson || next || stop.last) && (
                <button type="button" className={cn("guide-act -mr-2", (stop.plain || lesson) && "font-semibold")} onClick={() => (next ? goOn() : finish(!stop.plain))}>
                  {t(next || stop.plain ? "guide.next" : stop.last ? "guide.finish" : "guide.skip")}
                </button>
              )}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** A text of the guide, with the names of buttons in it, "**Play**", in bold. */
const Bold = ({ text }: { text: string }) => text.split("**").map((piece, at) => (at % 2 ? <strong key={at}>{piece}</strong> : piece));
