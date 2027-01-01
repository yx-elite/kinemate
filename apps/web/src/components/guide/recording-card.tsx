"use client";

import { t } from "@kinemate/words";
import { useState } from "react";
import type { ChatState } from "@/components/motion/chat-items";
import { ErrorNote } from "@/components/error-note";
import { ProgressBar } from "@/components/progress-bar";
import { Button } from "@/components/ui/button";

/** Stands in the place of the chat's box while a recorded run plays: that it is one, how far it is, and the way to its end. */
export function RecordingCard({ recorded: { seconds, events, played }, onSkip }: { recorded: NonNullable<ChatState["recorded"]>; onSkip: () => Promise<unknown> }) {
  const [skipping, setSkipping] = useState(false);
  const [problem, setProblem] = useState<string>();
  const name = t("guide.recording.name");
  return (
    <section aria-label={name} className="pane-inset flex flex-col gap-2 px-3.5 py-3 text-(length:--fs-name)">
      <div className="-my-1 flex items-center justify-between gap-2">
        <p className="font-medium">{name}</p>
        <Button
          variant="link"
          size="sm"
          className="-mr-1.5 shrink-0 px-1.5"
          disabled={skipping}
          onClick={() => {
            setSkipping(true);
            setProblem(undefined);
            onSkip().catch((failure: Error) => {
              setProblem(failure.message);
              setSkipping(false);
            });
          }}
        >
          {t("guide.recording.skip")}
        </Button>
      </div>
      <ProgressBar label={name} value={Math.min(1, played / events)} />
      <p className="text-xs text-muted-foreground">{t("guide.recording.about", { count: Math.max(1, Math.round(seconds / 60)) })}</p>
      <ErrorNote>{problem}</ErrorNote>
    </section>
  );
}
