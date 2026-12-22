"use client";

import { type Playback, PlayerSays } from "@kinemate/schema";
import { cn } from "cn";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useDark } from "@/hooks/use-dark";
import { previewSrc, type Share } from "./use-share";

/** How big the customer's page is drawn before it is made small to fit: a small laptop window, in the shape of a video. */
const PAGE = { width: 896, height: 504 };

/**
 * The customer's page itself, small and live, so it is the honest result of the choices. A choice
 * shows in it at once. Another machine, such as a saved version or one that just changed, is another
 * page: it opens behind the one you see, and takes its place once its machine shows. It takes no clicks here.
 */
export function LivePreview({ share }: { share: Share }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const dark = useDark();
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / PAGE.width));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const wanted = share.preview && `${share.preview.machine}/${share.tries}`;
  const [shown, setShown] = useState<string>();
  const pages = share.why ? [] : [...new Set([shown, wanted])].filter((page) => page !== undefined);
  // On the customer's own colours it follows yours, as it will follow theirs.
  const playback = share.preview?.playback && { ...share.preview.playback, theme: share.preview.playback.theme ?? (dark ? "dark" : "light") } satisfies Playback;
  return (
    <div ref={box} role={share.why ? undefined : "img"} aria-label={share.why ? undefined : "What your customer sees"} style={{ aspectRatio: `${PAGE.width} / ${PAGE.height}` }} className={cn("relative", share.why ? "slot-sm grid place-items-center" : "pane-cut stage-floor")}>
      {share.why && (
        <div role="status" className="grid gap-1 px-6 text-center text-[13px] text-balance">
          <p className="font-medium">No picture yet</p>
          <p className="text-muted-foreground">{share.why}</p>
        </div>
      )}
      {scale > 0 && pages.map((page) => <Page key={page} src={previewSrc(share)} playback={page === wanted ? playback : undefined} scale={scale} visible={page === shown} onReady={() => setShown(page)} />)}
    </div>
  );
}

/** One page, opened once with the choices of that moment. After that it hears each new `playback`. */
function Page({ src, playback, scale, visible, onReady }: { src: string; playback: Playback | undefined; scale: number; visible: boolean; onReady: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [opened] = useState(src);
  const [there, setThere] = useState(false);
  const ready = useEffectEvent(onReady);
  useEffect(() => {
    const hear = ({ source, data }: MessageEvent) => {
      if (source !== frame.current?.contentWindow || !PlayerSays.safeParse(data).success) return;
      setThere(true);
      ready();
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, []);
  useEffect(() => {
    if (there && playback) frame.current?.contentWindow?.postMessage(playback, location.origin);
  }, [there, playback]);
  return (
    <iframe
      ref={frame}
      title="What your customer sees"
      src={opened}
      tabIndex={-1}
      style={{ ...PAGE, transform: `scale(${scale})` }}
      className={cn("pointer-events-none absolute top-0 left-0 origin-top-left border-0 transition-opacity duration-300", !visible && "opacity-0")}
    />
  );
}
