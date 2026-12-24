"use client";

import { DesktopRow } from "@/components/desktop/desktop-row";
import PageFailed from "./(app)/error";

/** The same for a page outside the app's frame, such as Welcome, and for the frame itself. */
export default function AppFailed({ retry }: { retry: () => void }) {
  return (
    <>
      <DesktopRow />
      <PageFailed retry={retry} />
    </>
  );
}
