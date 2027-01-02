"use client";

import type { MakeStep, MakeTalk } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useState } from "react";
import { Ticking, WorkingMark } from "@/components/motion/chat-steps";
import type { Room } from "./talk-stage";

/** What she says while she thinks: a sentence of her own where her program tells one, else that it takes a while. */
type Doing = Pick<MakeTalk, "thinking" | "now"> & { step?: MakeStep };
export const thoughtOf = ({ thinking, step }: Doing) => thinking && (thinking.about ?? t(`make.thinks.${step ?? "change"}`));

/** What goes on right now and for how long, at the foot of the stage, so the picture never just stands still. `over` is the room of what stands under it, in pixels. */
export function DoingNote({ room, state, over }: { room: Room; state: Doing; over: number }) {
  const words = thoughtOf(state) ?? state.now;
  if (!words) return null;
  return (
    <div style={{ ...room.middle, bottom: room.foot + over }} className="flow pointer-events-none absolute inset-x-0 z-10 flex justify-center">
      <div style={{ maxWidth: Math.max(280, Math.min(640, (room.box?.width ?? 640) - room.covered.left - room.covered.right - 48)) }} className="veil pointer-events-auto flex h-9 items-center gap-2.5 px-3 text-xs">
        <WorkingMark />
        <span role="status" data-says={words} className="min-w-0 truncate">
          {words}
        </span>
        {/* Out of the status, or a screen reader says each second. */}
        <span aria-hidden className="shrink-0 tabular-nums">
          <Since key={state.thinking?.since ?? state.now} from={state.thinking?.since} />
        </span>
      </div>
    </div>
  );
}

/** Counts up from a moment the helper named, or from when this showed. */
function Since({ from }: { from: string | undefined }) {
  const [shown] = useState(Date.now);
  return <Ticking from={from ? Date.parse(from) : shown} />;
}
