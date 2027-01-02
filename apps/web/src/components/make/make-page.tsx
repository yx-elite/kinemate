"use client";

import { detailed, isSmall, type Sum } from "@kinemate/make";
import { MAKE_STEPS, type MakeState, type MakeStep, type ModuleSummary, type OpenedWorkspace } from "@kinemate/schema";
import { FOLDS, type MakeHandle, type PreviewState } from "@kinemate/viewer";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { ArrowRight, Box, Columns2, FileDown, Hash, History, Layers2, ListTree, Ruler, SlidersHorizontal } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useBuilder } from "@/components/builder-state";
import { SparklesIcon } from "@/components/icons/sparkles";
import type { PanelNames } from "@/components/model/panel-frame";
import { BarTool } from "@/components/model/bar-tool";
import { useFastenerHiding } from "@/components/model/use-fastener-hiding";
import { useSavedChoices } from "@/components/saved-choices";
import { still } from "@/components/still-icon";
import { UndoRedo } from "@/components/model/stage-tools";
import { Tag } from "@/components/tag";
import { Button, buttonVariants } from "@/components/ui/button";
import { useDark } from "@/hooks/use-dark";
import { useNewSaved } from "@/hooks/use-new-saved";
import { useStageMarks } from "@/hooks/use-stage-marks";
import { moduleApi, motionHref } from "@/lib/hrefs";
import { ConceptPanel } from "./concept/concept-panel";
import { ConceptStage } from "./concept/concept-stage";
import { ReplaySketch, WaitingSketch } from "./concept/replay-sketch";
import { useConcept } from "./concept/use-concept";
import { DoingNote, thoughtOf } from "./doing-note";
import { DrawnLogo } from "./drawn-logo";
import { FastenerFoot } from "./fastener-rows";
import { FilmPreview, type Paper } from "./film-preview";
import { type PaperHandle, PaperLayer } from "./paper-layer";
import { PartCursor } from "./part-cursor";
import { ExportMenu, PartDrawing, Waits } from "./part-drawing";
import { PartsList } from "./parts-list";
import { PlanPanel } from "./plan-panel";
import { SheetView } from "./sheet-view";
import { useDraft } from "./make-box";
import { StartPage } from "./start-page";
import { LooksSwitch } from "./stage-rows";
import { BackButton, StepsRow } from "./steps-row";
import { CycleBar, FOOT, isFresh, NoView, type Room, StageBars, TalkStage } from "./talk-stage";
import { useFold, useFolding } from "./use-fold";
import { clock, useLive } from "./use-live";
import { WorkspaceName } from "./workspace-menu";
import { usePlaced, useShownParts } from "./use-placed";
import { usePlayed } from "./use-played";
import { useReplay } from "./use-replay";
import { useSizes } from "./use-sizes";
import { useTalk } from "./use-talk";

const ICONS = { parts: still(ListTree), plan: still(Ruler), mechanism: still(SlidersHorizontal) };
const names = (step: MakeStep): PanelNames => ({
  parts: step === "concept" ? { label: t("make.concept.title"), icon: ICONS.mechanism } : { label: t("make.parts.title"), icon: ICONS.parts },
  details: { label: t("make.plan.title"), icon: ICONS.plan },
  chat: { label: t("model.panels.chat"), icon: SparklesIcon },
});
const LOOKS = () =>
  [
    { value: "sheet", label: t("make.looks.sheet"), icon: still(Ruler) },
    { value: "model", label: t("make.looks.model"), icon: still(Box) },
  ] as const;
/** How the machine came to be is a third one, once there is something to play again. */
const REPLAY = () => ({ value: "replay", label: t("make.looks.replay"), icon: still(History) }) as const;
/** Where the work is in the whole. */
const placeOf = (step: MakeStep) => t("make.place", { step: t(`make.steps.${step}`), n: MAKE_STEPS.indexOf(step) + 1, all: MAKE_STEPS.length });
/** The room the cube takes over the bar at the foot, in pixels. */
const CUBE_HIGH = 110;
const NO_PARTS: MakeState["parts"] = {};
const NO_SUMS: readonly Sum[] = [];

/** Where the drawing stands: in the free part of the stage. */
const paperIn = ({ box, covered }: Room): Paper | null => box && { left: covered.left, top: covered.top, width: Math.max(300, box.width - covered.left - covered.right), height: box.height - covered.top - covered.bottom };

/** The Make page: you say what you need, Kinora plans the machine, you approve the plan, and it is built part by part before you. */
export function MakePage({ workspace, module }: { workspace: Pick<OpenedWorkspace, "id" | "name">; module: Pick<ModuleSummary, "id" | "name"> }) {
  const dark = useDark();
  const { choices, take } = useSavedChoices();
  const { canEdit } = useBuilder();
  const talk = useTalk("make", workspace.id, module.id);
  const { state } = talk;
  const draft = useDraft();
  // Answered in the chat, whose parts she takes is kept for the next machine: the settings on this page learn it too.
  const suppliers = state?.options.suppliers;
  useNewSaved(suppliers, (before) => state && before !== undefined && suppliers && take({ suppliers }));
  // Cut off, such as by a window that was closed: it goes on by itself once you are back, and once only.
  const cut = canEdit && state?.behind === "stopped" && !state.running;
  const wentOn = useRef(false);
  const goOn = useEffectEvent(talk.catchUp);
  useEffect(() => {
    if (!cut || wentOn.current) return;
    wentOn.current = true;
    void goOn();
  }, [cut]);
  const step = state?.step ?? "concept";
  /** A step before this one, while you look at it again. A new step shows by itself. */
  const [looked, setLooked] = useState<{ at: MakeStep; shown: MakeStep } | null>(null);
  const shown = looked?.at === step ? looked.shown : step;
  const past = shown !== step;
  const sketches = shown === "concept" && !!state;
  // The layout as it was approved, when you look back at it.
  const earlier = shown === "layout" && past;
  const placed = usePlaced(shown === "concept" ? null : earlier ? state?.layout : state?.plan, earlier || (state?.whole ?? true));
  /** The sizes, live: with them `machine` is the plan as it would be made now. */
  const sizes = useSizes({ placed, whole: earlier || (state?.whole ?? true), state: earlier ? undefined : state, canEdit: canEdit && !earlier && !past, onBegin: talk.getReady, onSizes: talk.setSizes });
  const { machine } = sizes;
  /** The machine as the plan has it, for what needs no picture of every size you pull past. */
  const steady = sizes.pulls ? (placed?.machine ?? null) : machine;
  const concept = useConcept(state?.concept ?? null, state?.chosen ?? null, sketches && !past && !!state?.running, past || !canEdit ? undefined : (id, sizes) => void talk.setIdea(id, sizes));

  const view = useRef<MakeHandle>(null);
  const [drawn, setDrawn] = useState<PreviewState>("loading");
  const [chosen, setChosen] = useState<string | null>(null);
  const [numbered, setNumbered] = useState(false);
  const [drawing, setDrawing] = useState<string | null>(null);
  /** The plan shows as a drawing until it is built, unless you chose yourself. */
  const [asked, setAsked] = useState<"sheet" | "model" | "replay" | null>(null);
  const stageNow = state?.stage ?? "start";
  /** The layout is whole and waits for your yes, or its real parts are on their way: then it stands in 3D by itself. */
  const drafted = !earlier && !!state?.whole && step === "layout" && stageNow === "plan";
  // Once it stood, it stands while she changes it too, and doesn't lie down and get up with each of your words.
  const [stood, setStood] = useState(false);
  if (stood ? step !== "layout" : drafted) setStood(!stood);
  const planned = earlier || ((stageNow === "planning" || stageNow === "plan") && !drafted && !stood && !(step === "details" && state?.layout));
  const half = stageNow === "plan" && step !== "concept" && state?.whole === false;
  // Work that starts ends the replay, and it doesn't come back by itself.
  if (asked === "replay" && state?.running) setAsked(null);
  const replays = asked === "replay" && !!machine && !state?.running;
  const fasteners = useMemo(() => machine?.parts.filter(isSmall).flatMap(({ copies }) => copies.map(({ id }) => id)) ?? [], [machine]);
  const hiding = useFastenerHiding(`km-hidden:${workspace.id}/${module.id}/design`, fasteners);
  const fastenersHide = hiding.fasteners > 0;
  const hidden = useMemo(() => new Set(fastenersHide ? machine?.parts.filter(isSmall).map(({ id }) => id) : []), [fastenersHide, machine]);
  const layer = useRef<PaperHandle>(null);
  /** You moved the drawing. */
  const [aside, setAside] = useState(false);
  /** The view tools are only the way back to the whole drawing, until you leave it. */
  const [back, setBack] = useState(false);
  const folding = useFolding(view);
  const { moment, cycle: replay, build } = useReplay(workspace.id, module.id, machine, replays, hidden, (seconds) => folding.show(seconds, seconds - FOLDS.parts));
  const chose = asked === "replay" ? null : asked;
  const look = !machine ? "model" : replays && moment ? (moment.shows === "folds" || moment.shows === "parts" ? "model" : "sheet") : (chose ?? (planned ? "sheet" : "model"));
  if (back ? look !== "sheet" : aside && look === "sheet") setBack(!back);
  const fold = useFold(folding, { flat: look === "sheet", held: replays, ready: drawn === "ready" && !!machine, seconds: clock });
  /** What the sheet draws: the plan as it is, or as it stood at this moment of the replay. */
  const sheet = replays && moment ? moment.machine : machine;
  // What she works out now beats, as a part does while it is built.
  const shownStates = state?.running && stageNow === "planning" && !past ? Object.fromEntries(Object.entries(state.parts).map(([id, part]) => [id, state.at.includes(id) ? { ...part, state: "drawing" as const, mark: null } : part])) : sizes.parts;
  const shownParts = useShownParts(workspace.id, module.id, machine, earlier ? NO_PARTS : shownStates);
  useStageMarks({ drawn: drawn === "ready" ? { level: "high", lowered: false, plain: false, style: "shaded" } : undefined, dark, backdropDark: dark });
  // The one you chose shows, as long as it is chosen.
  const seenParts = useMemo(() => (hidden.size > 0 ? shownParts.filter(({ id }) => id === chosen || !hidden.has(id)) : shownParts), [shownParts, hidden, chosen]);
  /** Kinora works on the real parts: what isn't made yet is an outline. */
  const makes = !past && step === "details" && !!state?.running && !sizes.runs && (!!state.layout || stageNow !== "planning");
  const live = useLive({ machine, parts: seenParts, states: shownStates, on: makes, change: sizes.pulls ? "now" : makes ? "out" : "in", held: replays || fold.moving, folding });
  const shown3d = look === "model" && drawn === "ready" && !!machine;
  const played = usePlayed(view, steady, sizes.reach, shown3d && !replays, hidden, live.build !== null || sizes.pulls);
  /** What plays in the bar at the foot. Over the drawing it is out of sight, and there it stays as it was. */
  const plays = replays && moment ? replay : played.cycle;
  const numbers = useMemo(() => (numbered && machine ? machine.parts.flatMap((part, k) => (part.id === chosen || !hidden.has(part.id) ? [{ part: part.id, n: k + 1 }] : [])) : null), [numbered, machine, hidden, chosen]);
  const faults = useMemo(() => [...(state?.look ?? []).map(({ about }) => about), ...sizes.broken.flatMap((one) => (one.kind === "sum" ? [] : one.copies))], [state?.look, sizes.broken]);
  /** Where a file of the machine is, or the one of a part. */
  const file = (kind: string, part?: string) => `/api/${moduleApi(workspace.id, module.id, "make/file")}?kind=${kind}${part ? `&part=${part}&mark=${state?.parts[part]?.mark ?? ""}` : ""}`;

  const { measured } = sizes;
  const parts = Object.keys(state?.parts ?? NO_PARTS).length;
  const goes = (to: "concept" | "layout") => (to === "layout" ? t("make.steps.goesDetails") : step === "details" && parts > 0 ? t("make.steps.goesAll", { count: parts }) : t("make.steps.goesLayout"));
  /** The idea she lays out, until the first part of it is there. */
  const coming = step === "layout" && !past && !machine && state?.running ? state.concept?.ideas.find(({ id }) => id === state.chosen) : undefined;
  /** She plans right now: where she is, and while she works out the real parts, which are done. */
  const draws = !!state?.running && stageNow === "planning" && !past && !sketches;
  const at = draws ? (state.at.find((id) => machine?.parts.some((part) => part.id === id)) ?? null) : null;
  const progress = draws && step === "details" && state.plan && state.layout ? { done: detailed(state.plan, state.layout), now: state.at } : null;
  const choose = (idea: string) => void talk.choose(idea, idea === concept.idea?.id ? concept.sizes : {});
  const actions = state && !state.running && past && shown !== "details" && <BackButton to={shown} goes={goes(shown)} disabled={!canEdit} onBack={() => talk.back(shown)} />;
  const ahead = state && !state.running && !past && (
    <>
      {sketches && concept.ideas.length > 1 && concept.idea && (
        <Button variant="raised" onClick={() => concept.show("")}>
          <Columns2 />
          {t("make.concept.compare")}
        </Button>
      )}
      {sketches && concept.idea && (
        <Button disabled={!canEdit || !concept.worked} onClick={() => choose(concept.idea!.id)}>
          {t("make.concept.useThis")}
        </Button>
      )}
      {half && (
        <Button disabled={!canEdit} onClick={() => void talk.say(t("make.goOnWords"), [], state.options)}>
          {t("make.goOn")}
        </Button>
      )}
      {stageNow === "plan" && !sketches && machine && !half && (
        <Button disabled={!canEdit} onClick={() => (setAsked(null), void talk.approve())}>
          {t(step === "layout" ? "make.approveLayout" : state.concept ? "make.buildParts" : "make.approve")}
        </Button>
      )}
      {stageNow === "done" && (
        <>
          <ExportMenu
            behind={state.behind}
            onUpdate={canEdit ? talk.catchUp : undefined}
            files={[
              { label: t("make.export.step"), icon: Box, href: file("step") },
              { label: t("make.export.drawings"), icon: FileDown, href: file("zip") },
            ]}
          />
          <OpenMotion href={motionHref(workspace.id, module.id)} behind={state.behind} />
        </>
      )}
    </>
  );

  return (
    <>
      <TalkStage
        workspace={workspace}
        module={module}
        talk={talk}
        names={names(shown)}
        parts={sketches ? <ConceptPanel concept={concept} needs={state.concept?.needs ?? []} only={state.concept?.only ?? null} disabled={state.running} onNeed={canEdit && !past && !state.running ? (need, value) => void talk.setNeed(need, value) : undefined} /> : <PartsList machine={steady} parts={shown === "layout" ? NO_PARTS : (state?.parts ?? NO_PARTS)} planned={progress} chosen={chosen} onChoose={setChosen} onDrawing={setDrawing} foot={<FastenerFoot hiding={hiding} paths={fasteners} />} behind={state?.behind ?? null} change={canEdit && !earlier && !past && !state?.running ? talk : undefined} />}
        details={!state || sketches ? undefined : <PlanPanel state={earlier ? { ...state, plan: state.layout, whole: true, look: [], checks: [] } : state} machine={machine} sums={sizes.sums ?? NO_SUMS} sizes={sizes} chosen={chosen} measured={measured} canEdit={canEdit && !earlier && (!state.running || sizes.runs)} onChoose={(about) => setChosen(machine?.fastened.find(({ id }) => id === about)?.part ?? about)} />}
        start={state && <StartPage draft={draft} where={<WorkspaceName name={workspace.name} />} options={state.options} disabled={!canEdit} names={[workspace.name, module.name]} error={state.error} onOptions={talk.setOptions} onSend={talk.say} />}
        hint={step === "concept" ? (stageNow === "plan" ? t(concept.ideas.length > 1 ? "make.chat.chooseIdea" : "make.chat.useIdea") : null) : half ? t("make.chat.half") : stageNow === "plan" && state?.plan ? t(step === "layout" ? "make.chat.approveLayout" : "make.chat.approveOrChange") : stageNow === "done" && state ? state.behind ? t(`make.behind.${state.behind}`) : (state.look.length === 0 ? t("make.chat.built") : t("make.chat.builtLook", { count: state.look.length })) : null}
        place={placeOf(step)}
        thought={state ? thoughtOf(state) : null}
        tag={machine && <Tag className="mr-1.5 shrink-0">{t("make.draft")}</Tag>}
        edit={<UndoRedo history={sizes.history} />}
        steps={state?.concept && <StepsRow now={step} shown={shown} onShow={(next) => (setAsked(null), setLooked({ at: step, shown: next }))} />}
        actions={actions || ahead}
        looks={machine && state && <LooksSwitch label={t("make.looks.label")} value={replays ? "replay" : look} onChange={setAsked} choices={state.running || earlier ? LOOKS() : [...LOOKS(), REPLAY()]} />}
        fits={look === "sheet" && aside}
        turns={look === "model"}
        timeline={(look === "model" || replays) && plays.long > 0 && (replays || !live.build)}
        tools={5}
      >
        {(room) => (
          <>
            <FilmPreview
              ref={view}
              machine={look === "sheet" ? machine : steady}
              paper={paperIn(room)}
              flat={look === "sheet"}
              folds={replays || fold.moving}
              build={replays ? build : live.build}
              parts={live.parts}
              dark={dark}
              covered={room.covered}
              chosen={chosen}
              marked={faults}
              numbers={numbers}
              reach={played.reach}
              grid={choices.floorGrid}
              label={t("make.view", { name: module.name })}
              onPick={setChosen}
              onState={setDrawn}
              className={cn("absolute inset-0 transition-opacity duration-300", (drawn !== "ready" || !machine || (replays && moment?.shows === "sketch")) && "pointer-events-none opacity-0")}
            />
            {drawn === "failed" && look === "model" && <NoView />}
            {sketches && <ConceptStage concept={concept} needs={state.concept?.needs ?? []} room={room} running={state.running && !past} canChoose={canEdit && !past} onChoose={choose} />}
            {replays && moment?.idea && room.box && <ReplaySketch idea={moment.idea} clock={replay.clock} room={room} />}
            {(replays ? look === "sheet" || moment?.shows === "folds" : fold.drawn) && sheet && !moment?.idea && room.box && (
              <PaperLayer ref={layer} element={folding.paper} view={view} paper={paperIn(room)!} onMoved={(moved) => (setAside(moved), moved && !replays && setAsked("sheet"))}>
                {(onPlace) => <SheetView machine={sheet} {...paperIn(room)!} chosen={chosen} onChoose={setChosen} drawing={replays || draws} pulls={sizes.pulls} on={draws ? at : null} onPlace={onPlace} />}
              </PaperLayer>
            )}
            {coming && room.box && <WaitingSketch idea={coming} room={room} />}
            {draws && at && look === "model" && drawn === "ready" && <PartCursor view={view} part={at} />}
            {state?.running && !past && <DoingNote room={room} state={state} over={sketches || !machine ? 12 : look === "model" && room.lifted ? FOOT + CUBE_HIGH : FOOT} />}
            {/* It leaves softly when the first line is there. */}
            <AnimatePresence>
              {state && !isFresh(state) && !coming && !(sketches ? concept.ideas.length > 0 : machine) && (
                <motion.div exit={{ opacity: 0 }} transition={{ duration: 0.35 }} style={{ x: Math.round((room.covered.left - room.covered.right) / 2) }} className="pointer-events-none absolute inset-0 m-auto flex h-fit w-72 flex-col items-center gap-1 text-center text-[13px]">
                  {state.running && (
                    <div className="mb-7">
                      <DrawnLogo />
                    </div>
                  )}
                  <p className="font-medium">{t(`make.${sketches ? "sketchWaits" : "waits"}.${state.running ? "title" : "none"}`)}</p>
                  {state.running && <p className="text-muted-foreground">{t(sketches ? "make.sketchWaits.about" : "make.waits.about")}</p>}
                </motion.div>
              )}
            </AnimatePresence>
            {machine && plays.long > 0 && <CycleBar room={room} cycle={plays} />}
            {machine && drawn === "ready" && !replays && (
              <StageBars
                view={view}
                room={room}
                onFit={back ? () => layer.current?.home() : undefined}
                more={
                  <>
                    {!live.build && <BarTool label={t("make.assembly.title")} icon={<Layers2 size={16} />} pressed={played.apart} onClick={() => played.setApart(!played.apart)} />}
                    <BarTool label={t("make.numbers")} icon={<Hash size={16} />} pressed={numbered} onClick={() => setNumbered(!numbered)} />
                  </>
                }
              />
            )}
          </>
        )}
      </TalkStage>
      <PartDrawing name={drawing && (machine?.parts.find((part) => part.id === drawing)?.name ?? "")} dwg={state?.parts[drawing ?? ""]?.dwg} file={(kind) => file(kind, drawing ?? undefined)} onClose={() => setDrawing(null)} />
    </>
  );
}

/** Leads to the Motion page. It waits while the saved machine is not yet the one on screen. */
function OpenMotion({ href, behind }: { href: string; behind: MakeState["behind"] }) {
  const words = (
    <>
      <span>{t("make.openMotion")}</span>
      <ArrowRight />
    </>
  );
  if (!behind) return <Link href={href} className={buttonVariants({})}>{words}</Link>;
  return (
    <Waits why={t(`make.behind.${behind}`)}>
      <Button disabled>{words}</Button>
    </Waits>
  );
}
