"use client";

import { Keys } from "@/components/keys";
import { Skill } from "@kinemate/schema";
import { cn } from "cn";
import { BookmarkPlus, Check, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

const Skills = z.array(Skill);

/** The skills saved on this computer, and a way to save one. Undefined until read. */
export function useSkills() {
  const [skills, setSkills] = useState<Skill[]>();
  useEffect(() => {
    let live = true;
    api.get("skills", Skills).then((read) => live && setSkills(read), () => live && setSkills([]));
    return () => {
      live = false;
    };
  }, []);
  return {
    skills,
    save: async (name: string, hint: string) => setSkills(await api.post("skills", Skills, { name, hint })),
  };
}

/** What the note above the bar says: an offer, then the skill on its way, then saved. */
export type SkillNoteState = { kind: "offer"; hint: string; times: number } | { kind: "saving"; name: string } | { kind: "saved"; name: string };

/**
 * The note tucked behind the top of the bar, where Kinora offers to keep a hint you ask again and
 * again as a skill. **Yes** saves it, and the note says so, then how to use it.
 */
export function SkillNote({ state, onYes, onNotNow }: { state: SkillNoteState; onYes: () => void; onNotNow: () => void }) {
  return (
    <section aria-label="Skill" aria-live="polite" className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span aria-hidden className={cn("tile grid size-7 shrink-0 place-items-center", state.kind === "saved" && "text-ok")}>
        {state.kind === "offer" && <BookmarkPlus size={14} />}
        {state.kind === "saving" && <LoaderCircle size={14} className="motion-safe:animate-spin" />}
        {state.kind === "saved" && <Check size={14} />}
      </span>
      <div className="flex min-w-0 flex-1 basis-52 flex-col text-(length:--fs-name) leading-5">
        {state.kind === "offer" ? (
          <>
            <span className="font-medium">Turn this into a skill?</span>
            <span className="truncate text-xs text-muted-foreground">
              You asked this {state.times} times this week: &ldquo;{state.hint}&rdquo;
            </span>
          </>
        ) : (
          <>
            <span className="truncate font-medium">/{state.name}</span>
            <span className="text-xs text-muted-foreground">
              {state.kind === "saving" ? (
                "Saving skill"
              ) : (
                <>
                  Saved. Type <Keys id="ask" className="mx-0.5" /> to use it.
                </>
              )}
            </span>
          </>
        )}
      </div>
      {state.kind === "offer" && (
        // Where the bar is narrow, the buttons go under the words, so the words keep their room.
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Button type="button" variant="quiet" size="sm" onClick={onNotNow}>
            Not now
          </Button>
          <Button type="button" size="sm" onClick={onYes}>
            Yes
          </Button>
        </div>
      )}
    </section>
  );
}
