import { catchKinemateError, KinemateError, listRecent, summarizeWorkspace } from "@kinemate/workspace";
import type { ReactNode } from "react";
import { type Crumb, FrameShell, type RailWorkspace } from "./frame-shell";

type Props = {
  panel: ReactNode;
  crumbs: Crumb[];
  /** The workspace the rail links to. Left out, the frame finds the one opened last. */
  current?: RailWorkspace | null;
  children: ReactNode;
};

/**
 * The frame around a page: the rail, then one rounded shell with the panel and the page.
 * Each page draws its own frame with data it loaded on the server, so the panel and the
 * breadcrumbs are right in the first HTML and never flash.
 */
export async function Frame({ panel, crumbs, current, children }: Props) {
  return (
    <FrameShell panel={panel} crumbs={crumbs} current={current === undefined ? await lastOpened() : current}>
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
