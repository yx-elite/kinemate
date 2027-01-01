"use client";

import { Mark } from "@kinemate/design";
import { type PlayedStep, type Playback, type Timing, timing } from "@kinemate/schema";
import { backdropOf, type Drawn, type PreviewHandle, type PreviewState, useGlass, ViewCube } from "@kinemate/viewer";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { Bookmark, ChevronDown, Fullscreen, Maximize2, Minimize2, Pause, Play } from "lucide-react";
import { type CSSProperties, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Tool } from "@/components/model/stage-tools";
import { type Speed, speedText, usePlayer } from "@/components/motion/timeline/use-player";
import { Segmented } from "@/components/segmented";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Slider } from "@/components/ui/slider";
import { Says } from "@/components/says";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useDark } from "@/hooks/use-dark";
import { useFullScreen } from "@/hooks/use-full-screen";
import { usePhone } from "@/hooks/use-phone";
import { useStageMarks } from "@/hooks/use-stage-marks";
import { REPO_URL } from "@/lib/links";
import { seconds } from "@/lib/module-facts";
import { useShortcut } from "@/lib/shortcuts";
import { PlaybackView } from "./playback-view";

type View = RefObject<PreviewHandle | null>;

/**
 * What your customer sees when they open a shared file: the machine fills the window, with small bars
 * in the corners. Its name is at the top left, the views at the top right and the player at the bottom,
 * with the cycles over it when there are several.
 * View only. It runs inside the file, with no helper and no internet, so everything it shows is in
 * `playback` and in the 3D model at `src`, which is there once it is unpacked.
 * `topRoom` is how much of its top a page around it covers, in pixels: the two cards there stand under it, but not in full screen.
 */
export function CustomerPage({ playback, src, state, onState, topRoom = 0 }: { playback: Playback; src: string | undefined; state: PreviewState; onState: (state: PreviewState) => void; topRoom?: number }) {
  const { name, version, cycles, grid, plays, opens, views, watermark, theme, style } = playback;
  /** Which of the cycles plays, by its place. A preview may have fewer of them by now. */
  const [chosen, setChosen] = useState("0");
  const cycleAt = cycles?.[Number(chosen)] ? chosen : "0";
  const steps = cycles?.[Number(cycleAt)]?.steps;
  const motion = useMemo(() => playback.motion && (steps ? { ...playback.motion, steps } : playback.motion), [playback.motion, steps]);
  const shown = useMemo(() => ({ ...playback, motion }), [playback, motion]);
  const view = useRef<PreviewHandle>(null);
  const [drawn, setDrawn] = useState<Drawn>();
  const dark = useDark();
  const phone = usePhone();
  const backdrop = backdropOf(playback.background, dark, drawn?.plain ? "shaded" : style);
  useStageMarks({ drawn, dark, backdropDark: backdrop.dark });
  useEffect(() => {
    document.documentElement.dataset.theme = theme ?? "system";
  }, [theme]);

  const ready = state === "ready";
  const goToStart = useCallback(() => (opens ? view.current?.goTo(opens) : view.current?.showWhole()), [opens]);
  const hidden = playback.hidden.join("\n");
  // The file opens on the chosen view, and a preview goes there as soon as you choose another, or other parts.
  useEffect(() => {
    if (ready) goToStart();
  }, [ready, goToStart, hidden]);
  useShortcut("fit", () => view.current?.fitView(), ready);
  useShortcut("resetView", goToStart, ready);

  const times = useMemo(() => motion && timing(motion.steps), [motion]);
  const player = ready && motion !== null && times !== null && times.cycle > 0;
  // The switch stands there without a player too: a cycle with no steps has none, and the others must stay in reach.
  const bars = Number(player) + Number(ready && cycles !== undefined);
  // On a phone the view cube and the mark stand over them.
  const above = [undefined, "max-md:bottom-17", "max-md:bottom-28"][bars];
  const lines = backdrop.style && ({ "--line-stage": backdrop.dark ? "var(--line-on-dark)" : "var(--line-on-light)" } as CSSProperties);
  return (
    <TooltipProvider delay={400}>
      <Says />
      <main style={backdrop.style} className="stage-floor fixed inset-0 overflow-clip">
        {/* The grid waits while the machine opens, and goes as it comes: the 3D view draws its own. */}
        {grid && <div aria-hidden style={lines} className={cn("stage-grid absolute inset-0 transition-opacity duration-500", ready && "opacity-0")} />}
        {src && (
          <div className={cn("absolute inset-0 transition-opacity duration-500", !ready && "opacity-0")}>
            <PlaybackView
              ref={view}
              src={src}
              label={t("share.page.machine", { name })}
              playback={shown}
              style={style}
              backdrop={backdrop}
              // What a preview hides is not in the file.
              gone
              coveredBottom={bars > 0 ? (phone ? 68 : 60) + (bars - 1) * 44 : 0}
              onState={onState}
              onDrawn={setDrawn}
              className="size-full touch-none"
            />
          </div>
        )}
        {!ready && (
          <p role="status" className="on-stage absolute inset-0 grid place-items-center p-gutter text-center text-[13px] text-muted-foreground">
            {t(state === "failed" ? "share.page.no3d" : "share.page.opening")}
          </p>
        )}
        <div style={{ "--top-room": `${topRoom}px` } as CSSProperties} className="pointer-events-none absolute inset-x-3 top-3 flex translate-y-(--top-room) items-start justify-between gap-2 in-[:fullscreen]:translate-y-0">
          <h1 className={cn(BAR, "min-w-0")}>
            <span className={cn("flex min-w-0 items-center gap-2.5 px-2.5", phone ? "h-9" : "h-7")}>
              <span className="truncate font-heading text-[15px] font-semibold tracking-tight">{name}</span>
              {version && <span className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums">{version}</span>}
            </span>
          </h1>
          {ready && (
            <div role="toolbar" aria-label={t("share.page.view")} className={BAR}>
              {views.length > 0 && <Views view={view} views={views} big={phone} onStart={goToStart} />}
              <Tool label={t("share.page.fit")} shortcut="fit" side="bottom" render={<IconButton big={phone} onClick={() => view.current?.fitView()} />}>
                <Fullscreen size={16} />
              </Tool>
              <FullScreen big={phone} />
            </div>
          )}
        </div>
        {ready && (
          <div className={cn("pointer-events-none absolute bottom-3 left-3 flex", above)}>
            <ViewCube view={view} dark={backdrop.dark} className="pointer-events-auto ml-2" />
          </div>
        )}
        {watermark && (
          <a href={REPO_URL} target="_blank" rel="noreferrer" className={cn("on-stage veil focus-ring absolute right-3 bottom-4 flex h-7 items-center gap-1.5 px-2.5 text-xs", above)}>
            <Mark theme={backdrop.dark ? "dark" : "light"} size={14} decorative />
            {t("share.page.madeWith")}
          </a>
        )}
        {bars > 0 && (
          <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-center gap-2">
            {cycles && <Cycles names={cycles.map(({ name }) => name)} at={cycleAt} onChoose={setChosen} phone={phone} />}
            {player && <Player key={`${plays} ${cycleAt}`} view={view} steps={motion.steps} timing={times} plays={plays} phone={phone} />}
          </div>
        )}
      </main>
    </TooltipProvider>
  );
}

const BAR = "menu pointer-events-auto flex items-center gap-0.5 p-1";

/** A quiet button for an icon: 28 px as on Kinemate's own stage, and 36 px on a phone, for a finger. */
const IconButton = ({ big, ...props }: Omit<Parameters<typeof Button>[0], "size" | "variant"> & { big: boolean }) => <Button variant="quiet" size="icon-sm" {...props} className={cn(big && "size-9", props.className)} />;

/** How many letters the names of the cycles may have together to stand side by side. */
const SIDE_BY_SIDE = 48;

/** Which cycle plays: all of them side by side, or one button with a menu when they don't fit. */
function Cycles({ names, at, onChoose, phone }: { names: string[]; at: string; onChoose: (at: string) => void; phone: boolean }) {
  const label = t("share.page.cycles");
  const choices = names.map((name, place) => ({ value: String(place), label: name }));
  if (names.join("").length <= (phone ? SIDE_BY_SIDE / 2 : SIDE_BY_SIDE)) return <Segmented floats label={label} value={at} onChange={onChoose} choices={choices} className="pointer-events-auto" />;
  return (
    <DropdownMenu>
      <div className={BAR}>
        <DropdownMenuTrigger aria-label={label} render={<Button variant="quiet" size="sm" className="max-w-64 text-foreground" />}>
          <span className="truncate">{names[Number(at)]}</span>
          <ChevronDown />
        </DropdownMenuTrigger>
      </div>
      <DropdownMenuContent side="top" align="center" sideOffset={8} aria-label={label} className="w-64">
        <DropdownMenuRadioGroup value={at} onValueChange={(next) => onChoose(next as string)}>
          {choices.map((each) => (
            <DropdownMenuCheckItem key={each.value} value={each.value} className={cn(phone && "h-9")}>
              <span className="min-w-0 flex-1 truncate">{each.label}</span>
            </DropdownMenuCheckItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The views the engineer saved, and the one the file opened on. */
function Views({ view, views, big, onStart }: { view: View; views: Playback["views"]; big: boolean; onStart: () => void }) {
  const row = cn(big && "h-9");
  return (
    <DropdownMenu>
      <Tool label={t("share.page.views")} side="bottom" render={<DropdownMenuTrigger render={<IconButton big={big} />} />}>
        <Bookmark size={16} />
      </Tool>
      <DropdownMenuContent align="end" sideOffset={8} aria-label={t("share.page.views")} className="w-48">
        <DropdownMenuItem className={row} onClick={onStart}>
          {t("share.page.startView")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {views.map((each) => (
          <DropdownMenuItem key={each.id} className={row} onClick={() => view.current?.goTo(each)}>
            <span className="min-w-0 flex-1 truncate">{each.name}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Fills the whole screen, for a meeting. Not there where a page can't, such as on an iPhone. */
function FullScreen({ big }: { big: boolean }) {
  const { full, toggle } = useFullScreen();
  if (!document.fullscreenEnabled) return null;
  const Icon = full ? Minimize2 : Maximize2;
  return (
    <Tool label={t(full ? "share.page.leaveFullScreen" : "share.page.fullScreen")} side="bottom" render={<IconButton big={big} onClick={toggle} />}>
      <Icon size={16} />
    </Tool>
  );
}

/** Three are enough for someone who only looks. */
const SPEEDS: Speed[] = ["0.5", "1", "2"];
const inSeconds = (time: number) => numberText(time, 1, { minimumFractionDigits: 1 });

type PlayerProps = { view: View; steps: PlayedStep[]; timing: Timing; plays: boolean; phone: boolean };

/** The bar that plays the cycle, round and round: play or pause, the time, and the speed. */
function Player({ view, steps, timing, plays, phone }: PlayerProps) {
  const { playing, phase, settings, change, seek, onFrame, toggle } = usePlayer(view, timing, steps);
  useEffect(() => {
    if (plays) return view.current?.play(1, true);
    view.current?.pause();
    view.current?.setPlayhead(0);
  }, [view, plays]);
  // Parts the engineer let turn see-through do so while their step plays.
  useGlass(view, steps.filter(({ id }) => phase.running.has(id)).flatMap((step) => step.glass ?? []));
  useShortcut("play", toggle);
  return (
    <div role="group" aria-label={t("share.page.player")} className={cn(BAR, "w-full md:w-[32rem]")}>
      <Tool label={t(playing ? "share.page.pause" : "share.page.play")} shortcut="play" render={<IconButton big={phone} className="text-foreground" onClick={toggle} />}>
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </Tool>
      <Time cycle={timing.cycle} onFrame={onFrame} onSeek={seek} />
      <SpeedMenu speed={settings.speed} onChoose={(speed) => change({ speed })} phone={phone} />
    </div>
  );
}

/** The time and its slider. They stand apart because they draw again on every frame. */
function Time({ cycle, onFrame, onSeek }: { cycle: number; onSeek: (seconds: number) => void } & Pick<ReturnType<typeof usePlayer>, "onFrame">) {
  const [at, setAt] = useState(0);
  useEffect(() => onFrame(setAt), [onFrame]);
  return (
    <>
      <span className="shrink-0 px-1.5 text-[13px] whitespace-nowrap tabular-nums">
        {inSeconds(at)}
        <span className="text-muted-foreground">
          {" / "}
          {seconds(cycle)}
        </span>
      </span>
      <Slider label={t("share.page.time")} value={Math.min(at, cycle)} min={0} max={cycle} step={0.01} onChange={onSeek} valueText={(time) => t("share.page.timeOf", { time: inSeconds(time), cycle: inSeconds(cycle) })} className="min-w-0 flex-1 px-1.5" />
    </>
  );
}

/** The speed: a small button that opens the three speeds. */
function SpeedMenu({ speed, onChoose, phone }: { speed: Speed; onChoose: (speed: Speed) => void; phone: boolean }) {
  return (
    <DropdownMenu>
      <Tool label={t("share.page.speed")} render={<DropdownMenuTrigger render={<Button variant="quiet" size="sm" className={cn("w-11 px-0 tabular-nums", phone && "h-9")} />} />}>
        {speedText(speed)}
      </Tool>
      <DropdownMenuContent side="top" align="end" sideOffset={8} aria-label={t("share.page.speed")} className="w-28">
        <DropdownMenuRadioGroup value={speed} onValueChange={(next) => onChoose(next as Speed)}>
          {SPEEDS.map((each) => (
            <DropdownMenuCheckItem key={each} value={each} className={cn(phone && "h-9")}>
              <span className="flex-1 tabular-nums">{speedText(each)}</span>
            </DropdownMenuCheckItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
