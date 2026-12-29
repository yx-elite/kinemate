import { usePathname, useSearchParams } from "next/navigation";
import { useSavedChoices } from "@/components/saved-choices";
import { motionHref } from "@/lib/hrefs";
import { NEEDS_MOTION, stepNow } from "./guide-steps";

/** What the guide asks of the chat of a module while you are at a step where Kinora finds the motion: that it `opens` on the Motion page, and, on the sample machine, that Detect motion plays the `recorded` run. */
export function useGuideRun(moduleId: string) {
  const { guide } = useSavedChoices().choices;
  const pathname = usePathname();
  const view = useSearchParams().get("view");
  const here = guide !== null && !guide.hidden && guide.moduleId === moduleId && NEEDS_MOTION.includes(stepNow(guide));
  return { opens: here && `${pathname}?view=${view}` === motionHref(guide.workspaceId, moduleId), recorded: here && guide.sample !== undefined };
}
