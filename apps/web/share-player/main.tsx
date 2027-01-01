import "./no-eval";
import { CSPProvider } from "@base-ui/react/csp-provider";
import { Playback, PlayerSays, PREVIEW_MARK } from "@kinemate/schema";
import type { PreviewState } from "@kinemate/viewer";
import { localeFor, SAME_AS_COMPUTER, setLocale, spokenLanguages, t } from "@kinemate/words";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { CustomerPage } from "@/components/share/customer-page";
import { useTopRoom } from "@/components/share/top-room";
import { embeddedModel, embeddedPlayback } from "./embedded";

/** The Share window of Kinemate, when it shows this page as a preview. Any other page around it is not asked for anything: a browser refuses that between two websites. */
const shareWindow = window.parent !== window && location.hash === PREVIEW_MARK ? window.parent : null;

/** The page of a shared file, with the machine it holds. In the Share window it follows your choices, without opening again. */
function SharedFile({ first }: { first: Playback }) {
  const [playback, setPlayback] = useState(first);
  const [src, setSrc] = useState<string>();
  const [state, setState] = useState<PreviewState>("loading");
  const topRoom = useTopRoom();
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
  return <CustomerPage playback={playback} src={src} state={state} onState={setState} topRoom={topRoom} />;
}

// Whoever opens the file reads it in their own language: the first one their browser prefers that Kinemate
// speaks, else English. In the Share window it is in the language of the app around it.
const locale = shareWindow ? shareWindow.document.documentElement.lang : localeFor(SAME_AS_COMPUTER, navigator.languages, spokenLanguages());
setLocale(locale);
document.documentElement.lang = locale;

const playback = embeddedPlayback();
createRoot(document.getElementById("player")!).render(
  playback ? (
    // Nor may a part of it add styles of its own: player.css holds them.
    <CSPProvider disableStyleElements>
      <SharedFile first={playback} />
    </CSPProvider>
  ) : (
    <p className="stage-floor fixed inset-0 grid place-items-center p-gutter text-center text-[13px] text-muted-foreground">{t("share.page.newer")}</p>
  ),
);
