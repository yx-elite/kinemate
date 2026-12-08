import { catchKinemateError, currentPersonWithProfile, KinemateError, listRecent, summarizeWorkspace } from "@kinemate/workspace";
import type { ReactNode } from "react";
import { REPORT_PROBLEM_URL, VERSION } from "@/server/about";
import { FrameShell, type RailWorkspace } from "./frame-shell";

type Props = {
  panel: ReactNode;
  /** Short screen name shown in the mobile top bar beside the menu button. */
  title: string;
  /** The workspace the rail links to. Left out, the frame finds the one opened last. */
  current?: RailWorkspace | null;
  children: ReactNode;
};

/**
 * The frame around a page: the rail, then one rounded shell with the panel and the page.
 * Each page draws its own frame with data it loaded on the server, so the panel is right
 * in the first HTML and never flashes.
 */
export async function Frame({ panel, title, current, children }: Props) {
  return (
    <FrameShell
      panel={panel}
      title={title}
      current={current === undefined ? await lastOpened() : current}
      you={{ person: await currentPersonWithProfile(), version: VERSION, issueUrl: REPORT_PROBLEM_URL }}
    >
      {children}
    </FrameShell>
  );
}

async function lastOpened(): Promise<RailWorkspace | null> {
  const recent = await catchKinemateError(listRecent());
  if (recent instanceof KinemateError || !recent[0]) return null;
  const { id, name } = await summarizeWorkspace(recent[0]);
  return { id, name };
}
