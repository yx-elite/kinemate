import "./no-eval";
import { CSPProvider } from "@base-ui/react/csp-provider";
import { Playback, PlayerSays } from "@kinemate/schema";
import type { PreviewState } from "@kinemate/viewer";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { CustomerPage } from "@/components/share/customer-page";
import { embeddedModel, embeddedPlayback } from "./embedded";

/** The Share window of Kinemate shows this page as a preview, from the same address. A file someone opens never has such a window. */
const shareWindow = window.parent !== window && location.protocol.startsWith("http") ? window.parent : null;

/** The page of a shared file, with the machine it holds. In the Share window it follows your choices, without opening again. */
function SharedFile({ first }: { first: Playback }) {
  const [playback, setPlayback] = useState(first);
  const [src, setSrc] = useState<string>();
  const [state, setState] = useState<PreviewState>("loading");
  useEffect(() => {
    embeddedModel().then(setSrc, () => setState("failed"));
  }, []);
  useEffect(() => {
    if (state !== "loading") shareWindow?.postMessage({ kinemate: state } satisfies PlayerSays, location.origin);
  }, [state]);
  useEffect(() => {
    const hear = ({ source, origin, data }: MessageEvent) => {
      const chosen = source === shareWindow && origin === location.origin ? Playback.safeParse(data) : undefined;
      if (chosen?.success) setPlayback(chosen.data);
    };
    if (shareWindow) window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, []);
  return <CustomerPage playback={playback} src={src} state={state} onState={setState} />;
}

const playback = embeddedPlayback();
createRoot(document.getElementById("player")!).render(
  playback ? (
    // Nor may a part of it add styles of its own: player.css holds them.
    <CSPProvider disableStyleElements>
      <SharedFile first={playback} />
    </CSPProvider>
  ) : (
    <p className="stage-floor fixed inset-0 grid place-items-center p-gutter text-center text-[13px] text-muted-foreground">This file was made with a newer Kinemate. Ask for it again.</p>
  ),
);
