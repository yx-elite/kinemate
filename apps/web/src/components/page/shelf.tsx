"use client";

import type { ReactNode } from "react";
import { useReflow } from "@/hooks/use-reflow";
import { PageHeader } from "./page-header";
import { WidePage } from "./wide-page";

/**
 * A page of things that stand side by side, such as the workspaces on Home and the modules of one. It takes as many to a
 * row as fit with air round them, and stands in the middle. When the side panel or the details take some of the room,
 * the things glide to their new places. Its lists are `shelf-row`, and what glides in them has `data-reflow`.
 */
export function Shelf({ title, actions, children }: { title: ReactNode; actions: ReactNode; children: ReactNode }) {
  const box = useReflow<HTMLDivElement>();
  return (
    <WidePage ref={box} className="shelf">
      <PageHeader title={title} actions={actions} />
      {children}
    </WidePage>
  );
}
