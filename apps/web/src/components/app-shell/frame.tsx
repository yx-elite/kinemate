import { locale } from "@kinemate/words";
import { catchKinemateError, currentPersonWithProfile, KinemateError, listRecent, recentName } from "@kinemate/workspace";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { KeepLanguage } from "@/components/in-language";
import { PAGE_COOKIES } from "@/lib/page-cookies";
import { REPORT_PROBLEM_URL, VERSION } from "@/server/about";
import { makeIsOn } from "@/server/make-is-on";
import { FrameShell } from "./frame-shell";
import type { SideWorkspace } from "./sidebar";

type Props = {
  /** The page's own list in the sidebar, such as a workspace's modules. */
  panel: ReactNode;
  /** Short screen name shown in the mobile top bar beside the menu button. */
  title: string;
  /** The workspace the sidebar links to. Left out, the frame finds the one opened last. */
  current?: SideWorkspace | null;
  /** The page is a 3D stage that fills the shell, with the sidebar shut. */
  stage?: boolean;
  /** The list is the page's own menu, as in the settings, so the sidebar always comes open. */
  menu?: boolean;
  children: ReactNode;
};

/**
 * The frame around a page: the sidebar, with the page's own list in it, then one rounded shell with the page.
 * Each page draws its own frame with data it loaded on the server, so the list is right
 * in the first HTML and never flashes.
 */
export async function Frame({ panel, title, current, stage, menu, children }: Props) {
  return (
    <FrameShell
      panel={panel}
      title={title}
      designs={makeIsOn()}
      menu={menu}
      stage={stage ? { panelOpen: (await cookies()).get(PAGE_COOKIES.stagePanel)?.value === "open" } : undefined}
      current={current === undefined ? await lastOpened() : current}
      you={{ person: await currentPersonWithProfile(), version: VERSION, issueUrl: REPORT_PROBLEM_URL }}
    >
      <KeepLanguage sent={locale()} />
      {children}
    </FrameShell>
  );
}

async function lastOpened(): Promise<SideWorkspace | null> {
  const recent = await catchKinemateError(listRecent());
  if (recent instanceof KinemateError || !recent[0]) return null;
  return { id: recent[0].id, name: await recentName(recent[0]), path: recent[0].path };
}
