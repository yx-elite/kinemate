"use client";

import { PanelBack, PanelBody } from "@/components/app-shell/panel";

/** The panel for a page that couldn't open: only the way back. */
export function BackPanel() {
  return (
    <PanelBody>
      <PanelBack href="/">All workspaces</PanelBack>
    </PanelBody>
  );
}
