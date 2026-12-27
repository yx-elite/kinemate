import type { RaysState } from "@kinemate/viewer";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { STAGE_NOTE } from "@/components/model/stage-card";
import { Button } from "@/components/ui/button";

/** What the ray traced picture is doing, in one line. `why` is what keeps the live view on, such as a selected part. */
function wordsOf(rays: RaysState, why: "selected" | "cut" | undefined) {
  if (rays.state === "failed") return t("look.rays.failed");
  if (rays.state === "drawing") return t("look.rays.drawing");
  if (rays.state !== "shown") return t(why ? `look.rays.${why}` : "look.rays.waiting");
  return rays.share === 1 ? t("look.rays.done", { seconds: numberText(Math.round(rays.seconds)) }) : t("look.rays.finer", { percent: numberText(Math.round(rays.share * 100)) });
}

/** The note over a ray traced view: how far the picture is, and a way to keep it as a file. */
export function RaysNote({ rays, why, onSave }: { rays: RaysState; why?: "selected" | "cut"; onSave: () => void }) {
  const words = wordsOf(rays, why);
  return (
    <div role="status" className={cn(STAGE_NOTE, "whitespace-nowrap tabular-nums", rays.state === "failed" && "pr-3")}>
      {words}
      {rays.state !== "failed" && (
        <Button variant="raised" size="sm" disabled={rays.state !== "shown"} onClick={onSave}>
          {t("look.rays.save")}
        </Button>
      )}
    </div>
  );
}
