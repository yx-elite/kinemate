import { isDeepStrictEqual } from "node:util";
import { allowedIn, type ChangedGroup, type ChangedHides, type ChangedShot, type ChangedStep, draftOf, kinoraChange, type MotionFile, sameKinoraChange, type SentLine, toMs, type ToolboxChange, type TourShot } from "@kinemate/schema";
import { changeMotion, type HeldLock, MotionChangeError, readMotion, readNewestProposal } from "@kinemate/workspace";
import { asIs } from "@kinemate/words";
import { editTour, lineOf, saveLists, type TourEdit, type TourNow } from "./tour-line";

/** What a change of Kinora's does, on its card and in the chat: steps and groups of the motion, or shots of the tour `tourId`, and what all of it hides. */
type Changed = { steps: ChangedStep[]; groups?: ChangedGroup[]; shots?: ChangedShot[]; hides?: ChangedHides; tourId?: string };

/** A change Kinora hands in, worked out on its file as it is now. */
export type KinoraChange = {
  shown: Changed;
  /** Set when it would change nothing: why, as Kinora is told after "Nothing changed". */
  nothing?: string;
  /** Whether it waits for the engineer's Accept, with Ask before on. */
  asks: boolean;
  /**
   * Writes it into its file as that is then, and gives what went in. Refused when it would differ from what
   * its card showed: something it touches changed since, such as by an edit sent just before, which it would
   * put back.
   */
  write: () => Promise<Changed & { made?: TourShot[] }>;
};

/**
 * The saved motion of the cycle Kinora's change goes into. Refused, in words Kinora can act on, while its draft
 * waits for the engineer: then the step tools change the draft, as the tool box knows too.
 */
async function motionOf(held: HeldLock, cycle: string): Promise<MotionFile> {
  const [motion, newest] = await Promise.all([readMotion(held.root, held.moduleId, cycle), readNewestProposal(held.root, held.moduleId, cycle)]);
  if (!motion) throw new Error("There is no saved motion yet. Hand in a proposal first.");
  if (draftOf(motion, newest)) throw new Error("Your draft waits for the engineer, so change the draft instead: call the cycle tool again first.");
  return motion;
}

/**
 * A change to steps of `cycle`, or to groups, which every cycle shares. Steps the engineer allowed in this run don't ask again, and parts to turn
 * see-through are only a proposal on the step's card, so they go in at once. A change to a group always asks.
 */
export async function motionChange(held: HeldLock, cycle: string, change: ToolboxChange): Promise<KinoraChange> {
  const shown = kinoraChange(await motionOf(held, cycle), change);
  const { steps, groups } = shown;
  const allowed = allowedIn(change.allowed, steps.flatMap((step) => (step.before ? [step.before] : [])));
  const withGroups = groups.length > 0 && { groups };
  return {
    shown: { steps, ...withGroups },
    ...(steps.length === 0 && groups.length === 0 && { nothing: "the steps are like that already." }),
    asks: !change.seeThrough && (groups.length > 0 || !steps.every((step) => allowed.has(step.id))),
    async write() {
      const made = kinoraChange(await motionOf(held, cycle), change);
      if (!sameKinoraChange(made, shown)) throw new MotionChangeError(asIs("A step or group this change touches changed while it waited. Read the cycle again, then hand in the change again."));
      const saved = await changeMotion(held, made.changes, { cycle });
      // As saved, so Undo compares with what the file really holds.
      return { steps: made.steps.map((step) => ({ ...step, after: step.after && (saved.steps.find((found) => found.id === step.id) ?? step.after) })), ...withGroups };
    },
  };
}

/** What Kinora is told of an `edit` that changes nothing of a tour. */
const alreadySo = ({ shots, hiding }: TourEdit) =>
  shots
    ? "the shots are like that already."
    : hiding?.hide?.length
      ? "the tour hides just those already."
      : "the tour hides none of these. Fasteners hide all together, by a switch that is no tour's own: the engineer shows them at the foot of the parts list, and for a shared file in the Share window.";

/**
 * A change to shots of the showcase tour that `tour` reads as it is then, and the page `sent` with your
 * message, or to what the whole tour hides. The first one of a shot writes a tour made from the motion down whole, as an edit by hand does.
 * `parts` are the paths of the machine's parts.
 */
export async function tourChange(held: HeldLock, edit: TourEdit, tour: () => Promise<TourNow | undefined>, sent: SentLine | undefined, parts?: readonly string[]): Promise<KinoraChange> {
  const was = await tour();
  const { lists, changed, hides } = editTour(was, edit, parts);
  const [before, after] = [was!, { ...was!, shots: lists.shots ?? was!.shots }].map((line) => new Map(lineOf(line, sent).shots.map((shot) => [shot.id, shot])));
  const shots = changed.map((shot): ChangedShot => {
    const [had, has] = [before!.get(shot.id), after!.get(shot.id)];
    return { ...shot, ...(had?.shown && { stood: had.shown }), lasts: { ...(had && { before: toMs(had.ends - had.starts) }), ...(has && { after: toMs(has.ends - has.starts) }) } };
  });
  const shown = { steps: [], shots, ...(hides && { hides }), tourId: was!.id };
  return {
    shown,
    ...(changed.length === 0 && !hides && { nothing: alreadySo(edit) }),
    asks: true,
    async write() {
      const now = await tour();
      const { lists: next, ...again } = editTour(now, edit, parts);
      // Without a sent tour it is the main one, which may be another by now.
      if (now!.id !== was!.id || !isDeepStrictEqual(again, { changed, ...(hides && { hides }) })) throw new MotionChangeError(asIs("A shot this change touches changed while it waited. Read the camera line again, then hand in the change again."));
      await saveLists(held, now!.id, next);
      return { ...shown, ...(now!.made && next.shots && { made: now!.shots }) };
    },
  };
}
