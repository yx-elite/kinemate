import { catchKinemateError, currentPersonWithProfile, KinemateError, listRecent, recentName } from "@kinemate/workspace";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { PAGE_COOKIES } from "@/lib/page-cookies";
import { REPORT_PROBLEM_URL, VERSION } from "@/server/about";
import { FrameShell, type RailWorkspace } from "./frame-shell";

type Props = {
  panel: ReactNode;
  /** Short screen name shown in the mobile top bar beside the menu button. */
  title: string;
  /** The workspace the rail links to. Left out, the frame finds the one opened last. */
  current?: RailWorkspace | null;
  /** The page is a 3D stage that fills the shell, with the panel folded away. */
  stage?: boolean;
  /** The panel is the page's own menu, as in the settings, so it always comes open. */
  menu?: boolean;
  children: ReactNode;
};

/**
 * The frame around a page: the rail, then one rounded shell with the panel and the page.
 * Each page draws its own frame with data it loaded on the server, so the panel is right
 * in the first HTML and never flashes.
 */
export async function Frame({ panel, title, current, stage, menu, children }: Props) {
  return (
    <FrameShell
      panel={panel}
      title={title}
      menu={menu}
      stage={stage ? { panelOpen: (await cookies()).get(PAGE_COOKIES.stagePanel)?.value === "open" } : undefined}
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
  return { id: recent[0].id, name: await recentName(recent[0]) };
}
