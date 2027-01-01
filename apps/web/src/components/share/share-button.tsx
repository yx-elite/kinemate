"use client";

import type { VersionList } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Share2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useRef, useState } from "react";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { usePhone } from "@/hooks/use-phone";
import type { CloseAttempt } from "./share-dialog";

const ShareDialog = dynamic(() => import("./share-dialog").then((found) => found.ShareDialog), { ssr: false });

type Props = { workspaceId: string; moduleId: string; name: string; versions: VersionList | undefined; /** Reads the versions again. */ onRead: () => void; /** The saved version on the stage, if any: the window starts on it. */ shown: string | null; /** The parts you hid for yourself on the stage, by path. */ hid: readonly string[]; /** The open cycle on the stage of a module with several: a video shows it at first. */ on?: string; /** Shows the icon alone, where the stage's top row is short of room. */ small?: boolean; /** Why nothing can be shared now. The button is then off and says so. */ off?: string };

/** The Share button of the stage's top row, for everyone, also someone who only views. On a phone it is its icon alone. */
export function ShareButton({ onRead, small = false, off, ...machine }: Props) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const phone = usePhone();
  const bare = phone || small;
  const recording = useRef(false);
  const closeAttempt = useRef<CloseAttempt | null>(null);
  const onRecording = useCallback((now: boolean) => {
    recording.current = now;
  }, []);
  const show = (next: boolean) => {
    if (next) {
      setMounted(true);
      onRead();
    }
    setOpen(next);
  };
  const button = (
    <Button data-guide="share" variant="raised" aria-label={t("share.button")} disabled={off !== undefined} className={cn("on-stage", bare && "size-(--control) px-0")} onClick={() => show(true)}>
      <Share2 />
      {!bare && t("share.button")}
    </Button>
  );
  return (
    <>
      {off === undefined ? button : <Tip label={off}><span className="flex">{button}</span></Tip>}
      <Dialog
        open={open}
        onOpenChange={(next, details) => {
          if (!next && recording.current) {
            // Never discard a video silently: X and Escape ask the same question as Cancel.
            details.cancel();
            if (details.reason === "escape-key" || details.reason === "close-press") closeAttempt.current?.(details.reason);
          } else {
            show(next);
          }
        }}
      >
        {mounted && <ShareDialog {...machine} onRecording={onRecording} closeAttemptRef={closeAttempt} />}
      </Dialog>
    </>
  );
}
