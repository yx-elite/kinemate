import { type Guide, GUIDE_LESSONS, GUIDE_STEPS, type GuideStep } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { lookHref, moduleHref, modelHref, motionHref } from "@/lib/hrefs";

/** One place the guide can point at: the thing on the page, by its `data-guide`, and what the card says there. */
type Stop = {
  at: string;
  text: (guide: Guide) => string;
  side?: "top" | "left" | "right" | "bottom";
  /** No ring round it: the card stands there, and goes on with Next. */
  plain?: true;
  /** A click on it ends the step. */
  ends?: true;
  /** The last place of a lesson: its card has Done. */
  last?: true;
  /** Counts only once you were at the place `after`. A click there, or Next, says so. */
  after?: string;
};

/** On another page of the module, the way to Motion. */
const toMotion: Stop = { at: "page-motion", text: () => t("guide.steps.motion.openPage"), side: "bottom" };
/** For a lesson about a motion, on a machine that has none. */
const toDetect: Stop = { at: "detect", text: () => t("guide.steps.needsMotion"), side: "left" };
const toConnect: Stop = { at: "connect", text: () => t("guide.steps.needsAi"), side: "left" };
/** The machine opens for viewing. Only the person who builds it can change it. */
const toBuild: Stop = { at: "build", text: () => t("guide.steps.motion.build"), side: "bottom" };

/**
 * The places of each step, the last one first. The guide points at the first of them that is on the page now, so it
 * follows you whatever you do, and never needs to know how you got there.
 */
export const STOPS: Record<GuideStep, readonly Stop[]> = {
  look: [
    { at: "foot", text: () => t("guide.steps.look.text"), side: "top", plain: true },
    // On a phone the chat's bar is not at the foot of the stage: the card stands over its tools.
    { at: "section", text: () => t("guide.steps.look.text"), side: "top", plain: true },
    { at: "page-model", text: () => t("guide.steps.look.text"), side: "bottom" },
  ],
  motion: [
    { at: "accept", text: () => t("guide.steps.motion.accept"), side: "top", ends: true },
    { at: "question", text: () => t("guide.steps.motion.question"), side: "left" },
    { at: "detect", text: ({ sample }) => t(sample ? "guide.steps.motion.detect" : "guide.steps.motion.detectOwn"), side: "left" },
    { at: "connect", text: () => t("guide.steps.motion.connect"), side: "left" },
    toMotion,
    toBuild,
  ],
  play: [{ at: "play", text: () => t("guide.steps.play.text"), side: "top", ends: true }, toMotion],
  time: [toBuild, { at: "approve", text: () => t("guide.steps.time.approve"), side: "left", ends: true }, { at: "estimate", text: () => t("guide.steps.time.choose"), side: "top" }, { at: "step", text: () => t("guide.steps.time.any"), side: "top" }, toMotion],
  update: [
    { at: "update-confirm", text: () => t("guide.steps.update.confirm"), side: "bottom", ends: true },
    { at: "update", text: () => t("guide.steps.update.update"), side: "bottom" },
    toBuild,
    { at: "compare", text: () => t("guide.steps.update.compare"), side: "right" },
    { at: "versions", text: () => t("guide.steps.update.versions"), side: "bottom" },
    toMotion,
  ],
  share: [{ at: "share", text: () => t("guide.steps.share.text"), side: "bottom", ends: true }, toMotion],
  style: [
    toBuild,
    { at: "background", text: () => t("guide.steps.style.background"), side: "left", after: "style", last: true },
    { at: "style", text: () => t("guide.steps.style.style"), side: "left" },
    { at: "page-look", text: () => t("guide.steps.style.openPage"), side: "bottom" },
    toMotion,
  ],
  hand: [
    toBuild,
    { at: "make-motion", text: () => t("guide.steps.hand.make"), side: "left", ends: true },
    { at: "add-motion", text: () => t("guide.steps.hand.add"), side: "right" },
    toMotion,
    { at: "parts", text: () => t("guide.steps.hand.parts"), side: "right" },
  ],
  tour: [
    toBuild,
    { at: "shot-move", text: () => t("guide.steps.tour.move"), side: "left", after: "shot", last: true },
    { at: "shot", text: () => t("guide.steps.tour.shot"), side: "top", after: "play" },
    { at: "play", text: () => t("guide.steps.tour.play"), side: "top", after: "camera-view" },
    { at: "camera-view", text: () => t("guide.steps.tour.view"), side: "top" },
    toDetect,
    toConnect,
    toMotion,
  ],
  video: [
    { at: "save-video", text: () => t("guide.steps.video.save"), side: "top", last: true },
    { at: "video", text: () => t("guide.steps.video.choose"), side: "bottom" },
    toDetect,
    toConnect,
    toMotion,
    { at: "share", text: () => t("guide.steps.video.open"), side: "bottom" },
  ],
  version: [
    toBuild,
    { at: "save-note", text: () => t("guide.steps.version.note"), side: "bottom", ends: true },
    { at: "save-version", text: () => t("guide.steps.version.save"), side: "right" },
    { at: "module", text: () => t("guide.steps.version.menu"), side: "bottom" },
    // The same menu while a newer STEP file waits in it.
    { at: "versions", text: () => t("guide.steps.version.menu"), side: "bottom" },
    toMotion,
  ],
  section: [
    { at: "cut", text: () => t("guide.steps.section.cut"), side: "bottom", last: true },
    { at: "section", text: () => t("guide.steps.section.start"), side: "bottom" },
    { at: "page-model", text: () => t("guide.steps.section.openPage"), side: "bottom" },
  ],
  ask: [toBuild, toMotion, { at: "ask", text: () => t("guide.steps.ask.text"), side: "top", last: true }],
};

/** The places of `step` that another one waits for: a click on one, or Next, goes on. */
export const goesOn = (step: GuideStep, { at }: Stop) => STOPS[step].some(({ after }) => after === at);

const isLesson = (step: GuideStep) => GUIDE_LESSONS.some((lesson) => lesson === step);

/** The steps of a guide. A machine of your own has no newer file waiting to compare with. */
export const stepsOf = ({ sample }: Pick<Guide, "sample">): GuideStep[] => GUIDE_STEPS.filter((step) => step !== "update" || sample !== undefined);

/** Whether every step is done. The lessons don't count: they are there for when you want one. */
export const isReady = (guide: Guide) => stepsOf(guide).every((step) => guide.done.includes(step));

/** The step or lesson the guide is on: the one you picked, else the first step not done, or none once all are. */
export const stepNow = (guide: Guide): GuideStep | undefined => guide.now ?? stepsOf(guide).find((step) => !guide.done.includes(step));

/** The lesson the guide is on, if it is on one. */
export function lessonNow(guide: Guide) {
  const now = stepNow(guide);
  return now && isLesson(now) ? now : undefined;
}

/** The guide with `step` done. Without a motion there is nothing to play or approve, so skipping it skips those too. */
export const withDone = (guide: Guide, step: GuideStep, skipped = false): Guide => ({ ...guide, now: undefined, done: [...new Set([...guide.done, step, ...(skipped && step === "motion" ? (["play", "time"] as const) : [])])] });

/** Where a step begins, for a click on it in the list. */
export const stepHref = ({ workspaceId, moduleId }: Guide, step: GuideStep) => (step === "look" || step === "section" ? modelHref : step === "style" ? lookHref : motionHref)(workspaceId, moduleId);

/** The steps on the Motion page that need a motion: where there is none, Kinora finds it first. */
export const NEEDS_MOTION: readonly (GuideStep | undefined)[] = ["motion", "tour", "video"];

/** Whether `pathname` is a page of the module the guide goes on with. */
export function onGuidePage({ workspaceId, moduleId }: Guide, pathname: string) {
  const here = moduleHref(workspaceId, moduleId);
  return pathname === here || pathname.startsWith(`${here}/`);
}
