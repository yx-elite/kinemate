"use client";

import type { ModuleSummary, OpenedWorkspace } from "@kinemate/schema";
import { type PreviewHandle, ViewCube } from "@kinemate/viewer";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { Fullscreen, LoaderCircle, MonitorX, Pause, Play } from "lucide-react";
import { type CSSProperties, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { BuilderChip } from "@/components/builder-chip";
import { useBuilder } from "@/components/builder-state";
import { BarTool } from "@/components/model/bar-tool";
import { NameBar } from "@/components/model/name-bar";
import { PanelFrame, type PanelNames, PanelSide, usePanelGrips } from "@/components/model/panel-frame";
import { EDGE } from "@/components/model/panels";
import { usePanels } from "@/components/model/use-panels";
import { ViewTools } from "@/components/model/view-tools";
import { useSavedChoices } from "@/components/saved-choices";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/segmented";
import { Slider } from "@/components/ui/slider";
import { useBox } from "@/hooks/use-box";
import { useDark } from "@/hooks/use-dark";
import { usePhone } from "@/hooks/use-phone";
import { useShortcut } from "@/lib/shortcuts";
import { MakeChat } from "./make-chat";
import { GIVES, InSlot, StageRows, useRows } from "./stage-rows";
import type { Talk } from "./use-talk";

/** The room the bars at the top and at the foot take from the machine, in pixels. */
export const [TOP, FOOT] = [72, 72];
const NO_DETAILS = ["details"] as const;
const WIDTH = { parts: 264, details: 312, chat: 340 };
/** The least of the stage that stays free between floating panels, and where one starts under the choice of two. */
const [LEAST_STAGE, UNDER] = [360, 104];

/** The free part of the stage, for what a page draws on it. */
export type Room = {
  box: { width: number; height: number } | null;
  covered: { left: number; right: number; top: number; bottom: number };
  /** Moves something from the middle of the stage to the middle of its free part. */
  middle: CSSProperties;
  /** What takes the stage's own foot, such as the chat on a phone: everything at the foot stands over it, in pixels. */
  foot: number;
  /** The cube stands over the bar at the foot, for lack of room beside it. */
  lifted: boolean;
};

/** The least room of the name's own card with undo and redo in it: a few letters of the name still show. */
const LEAST_NAME = 240;

/**
 * The stage of a page where Kinora works on a machine with you: the chat, a list at the left and what it says in numbers beside it, the
 * name, and what you can do next. Until there is a talk, only the question with its box shows, over what `children` draws.
 */
export function TalkStage({ workspace, module, talk, names, parts, details = null, start, hint, place, thought = null, tag, edit, steps, actions, looks, timeline = true, turns = true, fits = false, tools = 3, children }: {
  workspace: Pick<OpenedWorkspace, "id" | "name">;
  module: Pick<ModuleSummary, "id" | "name">;
  talk: Talk;
  names: PanelNames;
  parts: ReactNode;
  /** Left out: there is nothing to say beside the list, and its panel is not there. */
  details?: ReactNode;
  /** What shows before the first words. */
  start: ReactNode;
  hint: string | null;
  /** Where the work is in the whole, such as "Plan, 1 of 4". */
  place: string;
  thought?: string | null;
  tag?: ReactNode;
  /** What changes the machine, such as undo and redo, after its name, as on Motion. */
  edit?: ReactNode;
  /** The steps of the work, at the left of the top row. */
  steps?: ReactNode;
  /** What comes next, at its right. */
  actions: ReactNode;
  /** What you look at, in the bar at the foot: a `LooksSwitch`. */
  looks?: ReactNode;
  /** Off while you look at something that doesn't play, such as a drawing: the bar is only the switch then. */
  timeline?: boolean;
  /** Off while it is no 3D view, such as a drawing: no cube and no tools. */
  turns?: boolean;
  /** The view tools show without it too: you moved the drawing, and they have the way back. */
  fits?: boolean;
  /** How many view tools the stage has at most. */
  tools?: number;
  children: (room: Room) => ReactNode;
}) {
  const phone = usePhone();
  const { view: lock, canEdit, act } = useBuilder();
  const { state } = talk;
  const stage = useRef<HTMLDivElement>(null);
  const box = useBox(stage);
  const bar = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const nameBox = useBox(bar);

  // You came here to change something: building starts by itself where nobody else builds.
  const free = lock?.kind === "free";
  const took = useRef(false);
  useEffect(() => {
    if (!free || took.current) return;
    took.current = true;
    act("take");
  }, [free, act]);

  const starts = !!state && isFresh(state);
  const here = (id: keyof typeof WIDTH) => id !== "details" || details !== null;
  const panels = usePanels({ page: "make", linked: false, phone, stage, bottom: 0, here, lacks: details === null ? NO_DETAILS : undefined });
  const grips = usePanelGrips(panels, stage, names);
  const [left, right] = starts ? [panels.nav, 0] : [panels.left + panels.nav, panels.right];
  const floating = (id: keyof typeof WIDTH) => (!phone && !starts && here(id) && panels.floats(id) && !panels.at[id] ? EDGE + WIDTH[id] : 0);
  const width = box?.width ?? 0;
  // The plan and the chat float in one corner: beside each other, or one before the other where there is no room for both.
  const corner = floating("details") > 0 && floating("chat") > 0;
  const beside = corner && width - left - right - floating("parts") - floating("details") - floating("chat") >= LEAST_STAGE;
  const [front, setFront] = useState<"details" | "chat">("chat");
  const swaps = corner && !beside;
  const atRight = beside ? floating("details") + floating("chat") : swaps ? floating(front) : Math.max(floating("details"), floating("chat"));
  const sheetBox = useBox(sheet, phone && !starts);
  const foot = phone && !starts ? (sheetBox?.height ?? 0) + 12 : 0;
  // On a phone what comes next has a line of its own under the steps.
  const covered = { left: left + floating("parts"), right: right + atRight, top: TOP + (phone && actions ? 44 : 0), bottom: foot + FOOT };
  const docked = panels.docks && panels.sides.left.open && !starts;
  const middle = { transform: `translateX(${Math.round((covered.left - covered.right) / 2)}px)` };
  // The name is a card at the left of the row, or stands over the open panel there.
  const name = docked ? 0 : (nameBox?.width ?? 0) + EDGE;
  const sides = { width, top: { left: left + name, right }, foot: { left: covered.left, right: covered.right, bottom: foot } };
  const chat = state && <MakeChat talk={talk} state={state} canEdit={canEdit} hint={hint ?? (state.stage === "start" && !state.error ? t("make.chat.stopped") : null)} place={place} thought={thought} names={[workspace.name, module.name]} />;

  return (
    <div ref={stage} data-make={state?.stage ?? ""} className="stage-floor @container/stage absolute inset-0 overflow-clip max-md:top-band">
      <StageRows sides={sides} phone={phone} steps={!starts && steps} actions={actions} looks={!starts && looks} timeline={timeline} turns={turns} fits={fits} tools={tools} about={`${place} ${lock?.chip ?? ""}`} builder={<Builder />}>
        {({ lifted }) => (
          <>
            {children({ box, covered, middle, foot, lifted })}
            {state === undefined && <LoaderCircle aria-hidden size={24} strokeWidth={1.5} className="absolute inset-0 m-auto animate-spin text-muted-foreground motion-reduce:animate-none" />}

            {starts && start}

            {state && !starts && !phone && (
              <>
                {(["left", "right"] as const).map((side) => (
                  <PanelSide key={side} side={side} panels={panels} names={names} grips={grips} here={here} shown />
                ))}
                <PanelFrame id="parts" label={names.parts.label} panels={panels} place={grips.place("parts")} float={{ corner: { top: 60, left: EDGE }, width: WIDTH.parts }}>
                  {parts}
                </PanelFrame>
                {swaps && (
                  <div className="absolute z-10 flex justify-end" style={{ top: 60, right: right + EDGE }}>
                    <Segmented floats label={t("make.corner")} value={front} onChange={setFront} choices={(["details", "chat"] as const).map((value) => ({ value, label: names[value].label }))} />
                  </div>
                )}
                {details !== null && (
                  <PanelFrame id="details" label={names.details.label} panels={panels} place={grips.place("details")} shown={!swaps || front === "details"} float={{ corner: { top: swaps ? UNDER : 60, right: EDGE }, aside: beside ? floating("chat") : 0, width: WIDTH.details }}>
                    {details}
                  </PanelFrame>
                )}
                <PanelFrame id="chat" label={names.chat.label} panels={panels} place={grips.place("chat")} shown={!swaps || front === "chat"} float={{ corner: { top: swaps ? UNDER : 60, right: EDGE }, width: WIDTH.chat, tall: true }}>
                  {chat}
                </PanelFrame>
              </>
            )}
            {phone && (
              <div ref={sheet} className="menu absolute inset-x-3 bottom-3 flex max-h-[45%] flex-col empty:hidden">
                {!starts && chat}
              </div>
            )}

            <NameBar bar={bar} docked={docked} left={docked ? panels.nav : left} width={panels.sides.left.covers} most={box ? Math.max((box.width - left - right) * 0.3, edit ? LEAST_NAME : 0) : undefined} workspaceId={workspace.id} module={module} tag={tag}>
              {edit && (
                <span className={cn("flex shrink-0 items-center", !docked && "gap-0.5")}>
                  {!docked && <span aria-hidden className="mx-1 h-4 w-px shrink-0 bg-border" />}
                  {edit}
                </span>
              )}
            </NameBar>
            {!phone && grips.layer}
          </>
        )}
      </StageRows>
    </div>
  );
}

/** Who builds, with fewer words as the row gets narrow. */
function Builder() {
  const { level } = useRows();
  return <BuilderChip size="default" words={level >= GIVES.dot ? "none" : level >= GIVES.builder ? "short" : "full"} />;
}

/** What a browser that can't show 3D says. */
export const NoView = () => (
  <p role="status" className="absolute inset-0 m-auto flex h-fit w-fit flex-col items-center gap-4 text-[13px] text-muted-foreground">
    <MonitorX aria-hidden size={24} strokeWidth={1.5} />
    {t("make.noView")}
  </p>
);

/** Nothing was said yet: the page asks what to do, in its middle. */
export const isFresh = ({ stage, running, chat }: NonNullable<Talk["state"]>) => stage === "start" && !running && chat.length === 0;

/** What plays. `words` stand in the place of the seconds. */
export type Playing = { words?: string; playing: boolean; setPlaying: (playing: boolean) => void; at: number; long: number; go: (seconds: number) => void };

const SAID = "truncate text-right text-xs text-muted-foreground tabular-nums";

/** What plays, in the bar at the foot of the stage: Play, where it stands, and its seconds or words. */
export function CycleBar({ cycle }: { room: Room; cycle: Playing }) {
  const { switched } = useRows();
  return (
    <InSlot name="cycle">
      {switched && <span aria-hidden className="mx-1.5 h-4 w-px shrink-0 self-center bg-border" />}
      <div data-cycle={cycle.words ? "words" : ""} className="flex min-w-0 flex-1 items-center gap-2 pr-2">
        <Button variant="quiet" size="icon-sm" aria-label={t(cycle.playing ? "make.pause" : "make.play")} onClick={() => cycle.setPlaying(!cycle.playing)}>
          {cycle.playing ? <Pause fill="currentColor" size={14} /> : <Play fill="currentColor" size={14} />}
        </Button>
        {/* A line too short to pull is left out, and then the seconds stand there whatever plays. */}
        <Slider label={t("make.cycle")} value={cycle.at} min={0} max={cycle.long} step={0.01} onChange={cycle.go} className="min-w-6 flex-1 @max-[9rem]:hidden" />
        {cycle.words && (
          <span data-says={cycle.words} className={cn(SAID, "max-w-1/2 min-w-12 shrink @max-[9rem]:hidden")}>
            {cycle.words}
          </span>
        )}
        <span className={cn(SAID, "w-12 shrink-0", cycle.words ? "hidden @min-[5.5rem]:@max-[9rem]:inline" : "@max-[5.5rem]:hidden")}>{t("make.seconds", { s: numberText(cycle.at, 1, { minimumFractionDigits: 1 }) })}</span>
      </div>
    </InSlot>
  );
}

/** The cube and the buttons of a machine in 3D, and its cycle to play. */
export function StageBars({ view, room, cycle, onFit, more }: { view: RefObject<Pick<PreviewHandle, "viewFrom" | "watchView" | "fitView" | "resetView"> | null>; room: Room; /** What plays, where the page has no bar for it by itself. */ cycle?: Playing; /** What you look at isn't the view, such as a drawing, and this shows all of it again. Then it is the only tool. */ onFit?: () => void; /** `BarTool`s before the usual ones. */ more?: ReactNode }) {
  const dark = useDark();
  const { choices } = useSavedChoices();
  useShortcut("fit", () => (onFit ?? (() => view.current?.fitView()))());
  useShortcut("resetView", () => view.current?.resetView());
  const { level } = useRows();
  return (
    <>
      <InSlot name="cube">
        <ViewCube view={view} dark={dark} glass={choices.seeThrough} className="-ml-1" />
      </InSlot>
      {cycle && cycle.long > 0 && <CycleBar room={room} cycle={cycle} />}
      <InSlot name="tools">
        <div role="toolbar" aria-label={t("model.bar.name")} className="menu flex items-center gap-1 p-1">
          {onFit ? <BarTool label={t("shortcuts.names.fit")} shortcut="fit" icon={<Fullscreen size={16} />} onClick={onFit} /> : <ViewTools onReset={() => view.current?.resetView()} onFit={() => view.current?.fitView()} more={more} shown={level >= GIVES.steps ? "last" : level >= GIVES.extras ? "fit" : "all"} />}
        </div>
      </InSlot>
    </>
  );
}
