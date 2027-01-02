"use client";

import { applyChanges, type ArrowChoices, type Background, type ChosenRef, cycleOf, type DrawnBox, changesOf, FIRST_CYCLE, isUnder, type JobKind, kinoraCommands, type Light, type Materials, ModelFile, moverOf, type ModuleJob, type ModuleSummary, MotionFile, type OpenedWorkspace, type ProposalListed, type Quality, type SavedViews, type Style, styledBy, type Tours, TreeFile, type Version } from "@kinemate/schema";
import { backdropOf, type Cost, type Drawn, type FoundMaterials, ModelPreview, type MoveArrow, type PreviewHandle, type PreviewState, type RaysState, ViewCube } from "@kinemate/viewer";
import { numberText, t } from "@kinemate/words";
import { cn } from "cn";
import { toast } from "sonner";
import { AnimatePresence, motion } from "motion/react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowDownFromLine, Axis3d, Bolt, Box, Boxes, ChartNoAxesGantt, ChevronDown, ChevronsDownUp, ChevronUp, Clapperboard, Copy, Eye, EyeOff, FileBox, Focus, Fullscreen, Group, ListTree, LoaderCircle, LocateFixed, type LucideIcon, MessageSquarePlus, MonitorX, Move, Palette, Pencil, Scan, ScissorsLineDashed, Search, TriangleAlert } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { type CSSProperties, type ReactNode, type Ref, useCallback, useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { LOOK_WIDTH, LookTitle, useLookWidth } from "@/components/look/look-width";
import { useBox } from "@/hooks/use-box";
import { Skel } from "@/components/skel";
import { ChatButton } from "@/components/motion/chat-button";
import type { KinoraAct, PendingChange } from "@/components/motion/kinora-act";
import { type ChatHandle, MOTION_WIDTH, useMotionWidth } from "@/components/motion/motion-width";
import { ViewsProvider } from "@/components/motion/suggested-views";
import { pathsOf } from "@/components/motion/refs";
import { moverIn } from "@/components/motion/make-move";
import { MakeMoveCard, useMakeMove } from "@/components/motion/make-move-card";
import { useCycles, useOpenCycle } from "@/components/motion/use-cycles";
import { useMotion } from "@/components/motion/use-motion";
import { useStageMarks } from "@/hooks/use-stage-marks";
import { partCopies } from "@/components/look/part-copies";
import { RaysNote } from "@/components/look/rays-note";
import { loadRays, useCanTrace } from "@/components/look/use-can-trace";
import { useChoice } from "@/components/look/use-choice";
import { BuilderChip } from "@/components/builder-chip";
import { useBuilder } from "@/components/builder-state";
import { RefreshCWIcon } from "@/components/icons/refresh-cw";
import { Tag } from "@/components/tag";
import { keysForFilm, useShortcut } from "@/lib/shortcuts";
import { Button, buttonVariants } from "@/components/ui/button";
import { useDark } from "@/hooks/use-dark";
import { barMoves, useMessage } from "@/components/motion/prompt-bar";
import { SparklesIcon } from "@/components/icons/sparkles";
import { still } from "@/components/still-icon";
import { useKept } from "@/hooks/use-kept";
import { usePhone } from "@/hooks/use-phone";
import { api } from "@/lib/api";
import { GLIDE } from "@/lib/glide";
import { lookHref, modelHref, moduleApi, moduleHref, modulePageHref, viewingOf } from "@/lib/hrefs";
import { ProcessingCard, stepText } from "@/components/workspace/processing-card";
import { ShareButton } from "@/components/share/share-button";
import { useVersions } from "@/components/workspace/saved-versions";
import { isLive, revisionJob, useModuleJobs } from "@/components/workspace/use-module-jobs";
import { type Fasteners, useFasteners } from "./fasteners";
import { HiddenFoot } from "./hidden-foot";
import { type MenuAnchor, type MenuEntry, PartMenu } from "./part-menu";
import { designName, moverKinds, type TreeRow } from "./tree-rows";
import { hiddenParts } from "./hidden-parts";
import { type ShownHiding, useHiddenParts } from "./use-hidden-parts";
import { PartsTree, partCount, usePartsTree } from "./parts-tree";
import { SelectedPart, SelectedParts } from "./selected-part";
import { holdsRow, samePaths, type Selection, withPick } from "./selection";
import { useSelection } from "./use-selection";
import { NewerNote, OtherFileNote, ViewingBanner } from "./viewing-banner";
import { CARD_TITLE, STAGE_NOTE, STAGE_TOP } from "./stage-card";
import { EmptyPanel, PanelHead, PanelProvider, usePanel } from "./panel";
import { DockPlace, PanelFrame, type PanelNames, PanelSide, usePanelGrips } from "./panel-frame";
import { EDGE, shareStack } from "./panels";
import { usePanels } from "./use-panels";
import { StageDrawer } from "./stage-drawer";
import { StageNav } from "./stage-nav";
import type { StepFile } from "./version-switch";
import { DisplayMenu } from "./display-menu";
import { ViewsCard } from "./views-card";
import { PickHint, useFacePick } from "./face-pick";
import { PlacementCard, type SavedPlacement, usePlacement } from "./placement-card";
import { SectionCard, useSection } from "./section";
import { useSavedChoices } from "@/components/saved-choices";
import { Readouts } from "./readouts";
import { OpenDesign } from "@/components/make/make-link";
import { menuOpen, StageTools, Tool, typing, UndoRedo, useUndoKeys, VIEW_KEYS } from "./stage-tools";
import { useHistory } from "./use-history";
import { TREE_WIDTH, type TreeLook, useTreeLook } from "./tree-look";
import { filmRows, HideIn, hideInFilm } from "@/components/tour/film-hiding";
import { TourProvider } from "@/components/tour/suggested-tour";
import { useCameraLine } from "@/components/tour/use-camera-line";
import { tourName } from "@/lib/tours";
import { useFilmHiding } from "@/components/tour/use-film-hiding";
import { TOUR_PLAY, type Showcase as ShowcaseState, useShowcase } from "@/components/tour/use-showcase";

const loadLookPanel = () => import("@/components/look/look-panel").then((found) => found.LookPanel);
const loadMotionPanel = () => import("@/components/motion/motion-panel").then((found) => found.MotionPanel);
const loadTimelineDock = () => import("@/components/motion/timeline/dock").then((found) => found.TimelineDock);
const loadCameraStage = () => import("@/components/tour/camera-stage").then((found) => found.CameraStage);
const loadShowcase = () => import("@/components/tour/showcase").then((found) => found.Showcase);

const LookPanel = dynamic(loadLookPanel, { ssr: false });
const MotionPanel = dynamic(loadMotionPanel, { ssr: false });
const TimelineDock = dynamic(loadTimelineDock, { ssr: false });
const CameraStage = dynamic(loadCameraStage, { ssr: false });
const Showcase = dynamic(loadShowcase, { ssr: false });

/** A tree not read yet. */
const NO_NODES: TreeFile["nodes"] = [];
const NO_PROPOSALS: readonly ProposalListed[] = [];
const NO_SIZES: ReadonlyMap<string, number> = new Map();
/** No parts marked. */
const NO_PATHS: readonly string[] = [];
/** No saved views: a list, so the first save keeps the shape the file has. */
const NO_VIEWS: SavedViews = [];
/** What asks Kinora for a showcase tour. */
const tourWords = () => kinoraCommands().find(({ name }) => name === "tour")!.text;
/** No arrow choices: every belt and group follows the rule. */
const NO_ARROWS: ArrowChoices = {};

/** What Kinora's card with a change of the tour takes over the chat's bar. */
const ASK_ROOM = 188;

/**
 * The Model, Look and Motion pages: one 3D stage for all three, so going from one to another never
 * loads the model again. `view` says which: "model" has the parts tree on the left, "look" has the
 * light and quality settings on the right, and "motion" the chat that finds what moves.
 *
 * The 3D stage fills the whole shell, and everything else lies over it: the bar along the top, the
 * tools and the cube at the foot, and the panels with the parts, the details and the chat, each on a
 * side or floating (`usePanels`), or as drawers on a phone. The timeline runs along the foot on Motion.
 * The model is framed in the part they leave free. The app's side panel and menus never move it. The
 * processing card floats at the bottom while a job runs. The 3D preview fills the stage once
 * processing has made its file. `revision` is the one on the stage, or null before the first import.
 */
export function ModelStage({
  workspace,
  module,
  revision,
  revisions,
  placement: savedPlacement,
  light: savedLight,
  quality: savedQuality,
  background: savedBackground,
  style: savedStyle,
  materials: savedMaterials,
  views: savedViews,
  arrows: savedArrows,
  tours: savedTours,
  parts: linked,
  view: page,
  version,
}: {
  workspace: Pick<OpenedWorkspace, "id" | "name">;
  module: Pick<ModuleSummary, "id" | "name" | "revision" | "newer">;
  revision: string | null;
  /** The module's STEP files, newest first, for the switch beside its name. */
  revisions: StepFile[];
  /** How the builder placed the machine, the up axis guessed from the STEP file's design program, and the module's last switch, which each save of the page goes with. */
  placement: SavedPlacement;
  /** The light the builder chose, if any. */
  light?: Light;
  /** The quality the builder chose, if any. */
  quality?: Quality;
  /** The background the builder chose, if any. */
  background?: Background;
  /** The visual style the builder chose, if any. */
  style?: Style;
  /** The materials the builder chose, if any. */
  materials?: Materials;
  /** The views the builder saved, if any. */
  views?: SavedViews;
  /** Which belts and groups the builder chose to always or never show their motion arrow, if any. */
  arrows?: ArrowChoices;
  /** The showcase tours, once the builder changed any. */
  tours?: Tours;
  /** The paths of the parts the address names: they open selected. */
  parts: readonly string[];
  view: "model" | "look" | "motion";
  /** The saved version shown instead of the module as it is now: then nothing can be changed. */
  version?: Version;
}) {
  const { id: workspaceId } = workspace;
  const { id: moduleId } = module;
  const voiceNames = useMemo(() => [workspace.name, module.name], [workspace.name, module.name]);
  const view = useRef<PreviewHandle>(null);
  const builder = useBuilder();
  const { you } = builder;
  /** Another STEP file than the one the module is on, named by the address. */
  const viewing = viewingOf(version?.id, revision, module.revision);
  const otherFile = viewing.revision;
  /**
   * Why nothing can be changed, while the stage shows something else than the module as it is now:
   * an old version, or another STEP file. Either only plays, for the builder too.
   */
  /** A newer Kinemate saved the module: this one only shows it. */
  const newer = Boolean(module.newer) || builder.view?.kind === "newer";
  const viewingWhy = version ? t("model.viewing.versionAbout") : otherFile ? t("model.viewing.backToChange") : newer ? t("builder.newer.detail") : undefined;
  const canEdit = builder.canEdit && !viewingWhy;
  const [tree, setTree] = useRevisionFile<TreeFile>(revision);
  const [model, setModel] = useRevisionFile<ModelFile>(revision);
  const [preview, setPreview] = useState<PreviewState>("loading");
  const dark = useDark();
  const phone = usePhone();
  /** Whether the drawers of the chat and of the parts are open, on a phone. */
  const [phoneChat, setPhoneChat] = useState(false);
  const [phoneParts, setPhoneParts] = useState(false);
  const [look, changeLook] = useTreeLook(page === "model" ? undefined : page);
  const lookApi = { path: moduleApi(workspaceId, moduleId, "look"), on: savedPlacement.on };
  const placement = usePlacement(moduleApi(workspaceId, moduleId, "placement"), savedPlacement, canEdit);
  /** Kinora's change that waits for your Accept: the timeline and the 3D view play it as a preview meanwhile. */
  const [pending, setPending] = useState<PendingChange | null>(null);
  /** The same, if it is one to a tour, to its shots or to what it hides: until you answer, nothing else changes them. */
  const tourWaits = pending && (pending.shots.length > 0 || pending.hides) ? pending : null;
  const history = useHistory(canEdit, tourWaits ? "tours" : undefined);
  // After a switch of the whole module, such as a rewind, an old step would bring half of the machine from before it back.
  const [on, setOn] = useState(savedPlacement.on);
  if (on !== savedPlacement.on) {
    setOn(savedPlacement.on);
    history.forgetModule();
  }
  /** The module's versions, for the switch beside its name, which says whether one keeps the module just as it is now. */
  const [versions, readVersions] = useVersions(workspaceId, moduleId);
  // Pre-warm the other stage panels during idle time so switching /model ↔ /look ↔ /motion stays instant.
  useEffect(() => {
    const warm = () => {
      void loadLookPanel().catch(() => {});
      void loadMotionPanel().catch(() => {});
      void loadTimelineDock().catch(() => {});
      void loadCameraStage().catch(() => {});
      void loadShowcase().catch(() => {});
    };
    if ("requestIdleCallback" in window) {
      const id = requestIdleCallback(warm, { timeout: 2000 });
      return () => cancelIdleCallback(id);
    }
    const timer = setTimeout(warm, 400);
    return () => clearTimeout(timer);
  }, []);
  const versionsAsOf = useRef(history.mark);
  const readAfterChange = useEffectEvent(readVersions);
  // A change makes the module differ from its versions, and Undo may make it the same as one again: read once the change had time to be saved.
  useEffect(() => {
    if (versionsAsOf.current === history.mark) return;
    versionsAsOf.current = history.mark;
    const timer = setTimeout(readAfterChange, 1500);
    return () => clearTimeout(timer);
  }, [history.mark]);
  useUndoKeys(history);
  const light = useChoice<Light>(lookApi, "light", savedLight, canEdit, history);
  const quality = useChoice<Quality>(lookApi, "quality", savedQuality, canEdit, history);
  const background = useChoice<Background>(lookApi, "background", savedBackground, canEdit, history);
  const style = useChoice<Style>(lookApi, "style", savedStyle, canEdit, history);
  const materials = useChoice<Materials>(lookApi, "materials", savedMaterials, canEdit, history);
  const views = useChoice<SavedViews>(lookApi, "views", savedViews ?? NO_VIEWS, canEdit, history);
  const arrowChoices = useChoice<ArrowChoices>(lookApi, "arrows", savedArrows ?? NO_ARROWS, canEdit, history);
  /** The CAD colours of the machine and of the selected part, as the 3D view found them. */
  const [found, setFound] = useState<FoundMaterials>();
  /** Whether the round handles on the factory floor show: while the factory's settings do. */
  const [factoryHandles, setFactoryHandles] = useState(false);
  const lookChoices = [light, quality, background, style, materials];
  const lookStates = lookChoices.map((choice) => choice.state);
  /** Saving while any is on its way, and only tried while any differs from the file. */
  const lookState = lookStates.includes("saving") ? "saving" : lookStates.includes("trying") ? "trying" : "saved";
  /** How the 3D view draws the picture now. */
  const [drawn, setDrawn] = useState<Drawn>();
  const backdrop = backdropOf(background.chosen, dark, drawn?.plain ? "shaded" : styledBy(style.chosen));
  /** What the ray traced picture is doing. Only the Look page has one: a machine that plays is never still long enough. */
  const [rays, setRays] = useState<RaysState>({ state: "off" });
  const traces = useCanTrace() && page === "look" && styledBy(style.chosen) === "raytraced" && !drawn?.plain;
  const saveRays = async () => {
    const picture = await view.current?.saveRays();
    if (!picture) return;
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(picture), download: [module.name, "png"].join(".") });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  };
  useStageMarks({ drawn, dark, backdropDark: backdrop.dark });
  const { selection, chosen, selected, select, selectAll } = useSelection(linked);
  /** Whether several parts are selected: then the card, the menu and the keys are about all of them. */
  const several = chosen.length > 1;
  /** The revision the address asks for, if any: the Material button and the Look card's X stay on it. */
  const asked = useSearchParams().get("revision") ?? undefined;
  const revisionApi = (file: "tree" | "model" | "fasteners" | "model/model.glb" | "model/model-far.glb") => moduleApi(workspaceId, moduleId, `revisions/${revision}/${file}`);
  const fasteners = useFasteners(revisionApi("fasteners"), model?.madeAt, history);
  /** How big each part is, in mm, as the 3D view measured it. */
  const [sizes, setSizes] = useState<ReadonlyMap<string, number>>(NO_SIZES);
  const measured = useCallback((metres: ReadonlyMap<string, number>) => setSizes(new Map([...metres].map(([path, size]) => [path, size * 1000]))), []);
  const groups = useMemo(() => ({ fasteners: fasteners.paths, sizes }), [fasteners.paths, sizes]);
  /** The parts you hid, on this browser only, for this revision. */
  const hiding = useHiddenParts(`km-hidden:${workspaceId}/${moduleId}/${revision}`, tree?.nodes ?? NO_NODES, groups, history);
  const nodeOf = useMemo(() => new Map((tree?.nodes ?? NO_NODES).map((node) => [node.path, node])), [tree]);
  const copies = useMemo(() => partCopies(tree?.nodes ?? NO_NODES), [tree]);
  const nameOf = (path: string) => nodeOf.get(path)?.name ?? path;
  /** What stands for the parts at `paths`: the name of one, or how many they are, with those inside sub-assemblies. */
  const wordsOf = useCallback(
    (paths: readonly string[]) => {
      if (paths.length === 1) return nodeOf.get(paths[0])?.name ?? paths[0];
      const own = new Set(paths);
      return t("counts.parts", { count: hiddenParts((path) => isUnder(own, path), [...nodeOf.values()]) });
    },
    [nodeOf],
  );
  const chosenWords = useMemo(() => wordsOf(chosen), [wordsOf, chosen]);
  /** What a right-click on the 3D view opened a menu for, a part or the empty stage (null), and where. */
  const [stageMenu, setStageMenu] = useState<{ path: string | null; at: MenuAnchor; all: boolean } | null>(null);
  const [lookWidth, setLookWidth] = useLookWidth();
  const [motionWidth, setMotionWidth] = useMotionWidth();
  const stageBox = useRef<HTMLDivElement>(null);
  // The model shows once the fasteners are known too, so they never vanish after it appears.
  const shown = model && preview === "ready" && fasteners.ready;
  /** How tall the timeline stands at the bottom of the stage, in pixels: 0 while it doesn't show. */
  const [dockHeight, setDockHeight] = useState(0);
  /** The chat is about the module as it is now, so it is there only while the stage shows that, once the machine is drawn. */
  const chatHere = Boolean(shown) && !viewingWhy;
  /** The parts, the details of what you chose and the chat: where each stands, and which are open. */
  const panels = usePanels({ page, linked: linked.length > 0, phone, stage: stageBox, bottom: dockHeight, here: (id) => id !== "chat" || chatHere, onFloat: (id) => id === "parts" && changeLook({ shut: false }) });
  /**
   * The chat with Kinora, on every page with the 3D view. On a desk its bar waits at the bottom of the
   * stage for as long as the chat itself doesn't show, and the chat opens once you send or click the
   * bar. On a phone the chat is a drawer that the Chat button opens.
   */
  const chatOpen = panels.chatOpen && chatHere;
  const chat = useRef<ChatHandle>(null);
  /** What AI runs handed in, newest first: the newest one for the open cycle plays on the Motion page until you accept it. */
  const [proposals, setProposals] = useState<readonly ProposalListed[]>(NO_PROPOSALS);
  const [askedCycle, openCycle] = useOpenCycle(`${workspaceId}/${moduleId}`);
  /** Takes the tour's cameras along with a change of the motion. */
  const goesAlong = useRef<ShowcaseState["goAlong"]>(undefined);
  /** The tours of each cycle, as this window has them. */
  const cycleTours = useRef<Pick<ShowcaseState, "toursIn" | "toursBack">>(undefined);
  const motionFile = useMotion(workspaceId, moduleId, version ? NO_PROPOSALS : proposals, canEdit, history, { cycle: askedCycle, onOpen: openCycle, you, version: version?.id, onChange: (...change) => goesAlong.current?.(...change), toursOf: (cycle) => cycleTours.current?.toursIn(cycle), onToursBack: (...back) => cycleTours.current?.toursBack(...back) });
  const cycles = useCycles(motionFile, openCycle);
  /** The open cycle while the module has several. */
  const cycle = cycles.all.length > 1 ? motionFile.open : undefined;
  /** A move you make by hand, from a part's menu on the Motion page: never while Kinora's draft shows, which you accept first. */
  const makeMove = useMakeMove({ view, motion: motionFile.saved ?? null, change: motionFile.change, up: placement.placed.up, nameOf });
  const canMake = page === "motion" && canEdit && motionFile.saved !== undefined && !motionFile.draft;
  const section = useSection();
  const facePick = useFacePick(
    (picked) => ("cut" in picked ? section.onCut(picked.cut) : "face" in picked ? makeMove.picked(picked.face) : void placement.change(picked)),
    (kind) => kind === "cut" && section.pickStopped(),
  );
  /** The Section button: opens the tool, from the cut there is or from a face you pick, or, while it is open, keeps what it shows. */
  const toggleSection = () => {
    if (!section.editing) {
      section.open();
      if (!section.cut) facePick.start("cut");
    } else {
      if (facePick.picking?.kind === "cut") facePick.stop();
      section.done();
    }
  };
  // What Kinora waits with is in the cycle its message was about: it opens once, so you see what you answer.
  const waitsIn = pending && motionFile.whole ? (pending.cycle ?? FIRST_CYCLE) : undefined;
  const pendingHere = pending !== null && waitsIn === motionFile.open;
  const showWaiting = useEffectEvent(() => cycles.all.some(({ id }) => id === waitsIn && id !== motionFile.open) && openCycle(waitsIn!));
  useEffect(() => void showWaiting(), [pending, waitsIn]);
  const ghost = useMemo(() => (pending && pendingHere && !tourWaits && motionFile.motion && !motionFile.draft ? previewOf(motionFile.motion, pending) : null), [pending, pendingHere, tourWaits, motionFile.motion, motionFile.draft]);
  /** Whether you can edit a belt, slide or turn that is there: not over a change of Kinora's that waits, nor while another card of a move is open. */
  const canEditMotion = canMake && !ghost && !makeMove.draft;
  /** What Kinora did on the timeline since this page opened, in order, for its cursor to act out. */
  const [acts, setActs] = useState<readonly KinoraAct[]>([]);
  const took = useRef(motionFile.took);
  const shows = useRef(openCycle);
  useEffect(() => {
    took.current = motionFile.took;
    shows.current = openCycle;
  });
  /** Makes a change of Kinora's to the tour on the shots here. */
  const tookShots = useRef<ShowcaseState["took"]>(undefined);
  const onAct = useCallback((act: KinoraAct) => {
    if (act.kind === "motion") {
      void took.current(act);
      // A change you took back in the chat shows, in whichever cycle it was.
      if (!act.made && act.cycle) shows.current(act.cycle);
    }
    else if (act.kind === "tour") tookShots.current?.(act);
    else setActs((before) => [...before, act]);
  }, []);
  /** Where the chosen step's card goes, on the stage's right, beside the chat when it is open. */
  const [cardPlace, setCardPlace] = useState<HTMLElement | null>(null);
  /** Where each moving group stands as drawn, in mm, which puts it under its station on the timeline. */
  const [middles, setMiddles] = useState<ReadonlyMap<string, readonly [number, number, number]>>();
  /** Each group's box as drawn, in mm, which places what the machine carries: who holds it shows on the timeline. */
  const [boxes, setBoxes] = useState<ReadonlyMap<string, DrawnBox>>();
  const measuredGroups = useCallback((found: ReadonlyMap<string, readonly [number, number, number]>, drawn: ReadonlyMap<string, DrawnBox>) => {
    setMiddles(found);
    setBoxes(drawn);
  }, []);
  /** The parts of the step chosen on the timeline, marked in 3D. */
  const [stepMarked, setStepMarked] = useState<readonly string[]>(NO_PATHS);
  /**
   * The menu of the part or sub-assembly at `path`, the same in the tree and in 3D, in three groups
   * with a line between them: how you see it (fit, show only, hide), what it is on this page (its
   * material, the builder's fastener answer, the group it moves with), and what you take from it (to
   * the chat, or its part number). The middle group leaves no line when it is empty. `more` goes with
   * the first group, such as Open all inside on a tree row.
   */
  const menuOf = (path: string, more: MenuEntry[] = []): MenuEntry[] => {
    const hidden = stageHiding.isHidden(path);
    const only = stageHiding.only !== null && samePaths(stageHiding.only, [path]);
    const facts = canEdit && nodeOf.get(path)?.kind === "part" ? fasteners.factsOf(path) : undefined;
    const mover = page === "motion" ? beltOrGroupOf(path) : undefined;
    // The chat is there once the 3D view shows.
    const chatting = canEdit && shown;
    // Without a step there is no cycle yet, and no line for a shot to stand on.
    const films = page === "motion" && canEdit && shown && !viewingWhy && !phone && motionFile.motion?.steps.length ? motionFile.motion : null;
    const onPage: MenuEntry[] = [
      ...(page === "model" ? [{ label: t("model.menu.material"), icon: Palette, href: lookHref(workspaceId, moduleId, asked) }] : []),
      ...(page === "look" ? [{ label: t("model.menu.changeMaterial"), icon: Palette, onClick: () => { select(path); showDetails(); } }] : []),
      ...(facts && page === "model" ? [{ label: t(facts.fastener ? "model.menu.notFastener" : "model.menu.markFastener"), icon: Bolt, onClick: () => void fasteners.mark([path], !facts.fastener) }] : []),
      ...(mover ? [{ label: t("model.menu.showMover", { mover: mover.name }), icon: Boxes, onClick: () => setStepMarked(mover.parts) }] : []),
      ...(!mover && canMake && !makeMove.draft ? [{ label: t("model.menu.makeMove"), icon: Move, guide: "add-motion", onClick: () => startMove([path]) }] : []),
      ...(mover && canEditMotion && moverIn(motionFile.saved!, mover.id) ? [{ label: t("model.menu.editMove"), icon: Pencil, onClick: () => editMove(mover.id) }] : []),
      ...(films && !cameraLine.waiting && films.groups.some(({ id }) => id === mover?.id) ? [{ label: t("model.menu.followShot"), icon: LocateFixed, onClick: () => filmPart(path, true) }] : []),
      ...(films && !cameraLine.waiting ? [{ label: t("model.menu.showShot"), icon: Clapperboard, onClick: () => filmPart(path, false) }] : []),
    ];
    return [
      { label: t("shortcuts.names.fit"), icon: Fullscreen, shortcut: "fit" as const, disabled: hidden, onClick: () => view.current?.fitPart(path) },
      { label: t(only ? "model.show.rest" : "model.show.only"), icon: Focus, shortcut: "showOnly" as const, disabled: film.on, onClick: () => hiding.showOnly(only ? null : [path]) },
      ...hideRows([path], { label: t(hidden ? "model.show.show" : "model.show.hide"), icon: hidden ? Eye : EyeOff, shortcut: "hide" as const, onClick: () => hiding.toggle([path]) }),
      ...copiesRow([path]),
      ...more,
      ...(onPage.length > 0 ? ["line" as const, ...onPage] : []),
      "line",
      ...(chatting ? [{ label: t("model.menu.addToChat"), icon: MessageSquarePlus, shortcut: "addToChat" as const, onClick: () => addToChat([path]) }] : []),
      ...(chatting && mover ? [{ label: t("model.menu.addMover", { mover: mover.name }), icon: MessageSquarePlus, onClick: () => addMoverToChat(mover) }] : []),
      copyNumber(nameOf(path)),
    ];
  };
  /** Whether all the selected are fasteners, or undefined while that can't be answered for all of them: one is a sub-assembly, or you don't build. */
  const chosenFasteners = (() => {
    if (!several || !canEdit) return undefined;
    const facts = chosen.map((path) => (nodeOf.get(path)?.kind === "part" ? fasteners.factsOf(path) : undefined));
    return facts.every((one) => one !== undefined) ? facts : undefined;
  })();
  /** The rows of a menu that hide the parts at `paths`, or show them: in the film while the stage shows that, or for yourself (`own`), and then also in the film without going there. */
  const hideRows = (paths: readonly string[], own: MenuEntry): MenuEntry[] => {
    if (film.on) return filmRows(film, paths);
    const films = page === "motion" && canEdit && Boolean(shown) && !phone && showcase.shots.length > 0;
    return [own, ...(films ? [hideInFilm(film, paths, tourName(showcase.tour), (id) => cameraLine.shots.findIndex((shot) => shot.id === id) + 1)] : [])];
  };
  /** What a part's menu in 3D is about: the part, and on Motion what it moves with. */
  const titleOf = (path: string) => {
    const mover = page === "motion" ? beltOrGroupOf(path) : undefined;
    return mover ? t("model.menu.partIn", { part: nameOf(path), mover: mover.name }) : nameOf(path);
  };
  /** Opens the card of a move with `open`, in place of the chosen step's card. */
  const openMove = (open: () => void) => {
    select(null);
    setStepArrow(null);
    setClears((count) => count + 1);
    // The camera's view of the film has no tools and no view cube.
    cameraLine.choose(null);
    cameraLine.setMode("free");
    open();
    setPhoneParts(false);
    showDetails();
  };
  const startMove = (paths: readonly string[]) => openMove(() => makeMove.start(paths));
  const editMove = (id: string) => openMove(() => makeMove.edit(id));
  /** The same from its row on the timeline: its parts may be small or behind others, so the 3D view goes to them and sees through what stands before them, until the card closes. */
  const editRow = (id: string) => {
    editMove(id);
    const paths = moverIn(motionFile.saved!, id)?.parts ?? [];
    view.current?.fitParts(paths);
    view.current?.seeThrough({ paths });
  };
  // However the card closes, also by Undo or on another page, nothing is see-through for it any more.
  const makes = makeMove.draft !== undefined;
  useEffect(() => {
    if (!makes) view.current?.seeThrough(null);
  }, [makes]);
  /** The belt or moving group a part belongs to on the timeline, if any. */
  const beltOrGroupOf = (path: string) => {
    const found = motionFile.motion;
    return found ? moverOf([...found.belts, ...found.groups], path) : undefined;
  };
  /** Points Kinora at a belt or moving group. */
  const addMoverToChat = (mover: { id: string; name: string }) => chat.current?.ask([{ mover: mover.id, words: mover.name }]);
  /** Points Kinora at parts, each with its own number: a chip keeps the whole path, with the copy's number, so Kinora knows which copy you mean. */
  const addToChat = (paths: readonly string[]) => chat.current?.ask(paths.map((path) => ({ path, words: nameOf(path) })));
  useAddKey(canEdit ? chosen : NO_PATHS, addToChat);
  /** The numbered things the chat points at, and the number under the pointer there: each gets a pin in 3D. */
  const [chatRefs, setChatRefs] = useState<{ refs: readonly ChosenRef[]; lit: number | null }>(NOT_POINTED);
  const onRefs = useCallback((refs: readonly ChosenRef[], lit: number | null) => setChatRefs(refs.length === 0 ? NOT_POINTED : { refs, lit }), []);
  /** What moves each part, for the small sign on its row. Only Motion is about what moves. */
  const kindOf = useMemo(() => moverKinds(page === "motion" ? motionFile.motion : null), [page, motionFile.motion]);
  const pins = useMemo(() => chatRefs.refs.map((ref) => ({ n: ref.n, paths: pathsOf(ref, motionFile.motion), lit: ref.n === chatRefs.lit })), [chatRefs, motionFile.motion]);
  /** The chosen step's move, as an arrow on its group in 3D. */
  const [stepArrow, setStepArrow] = useState<MoveArrow | null>(null);
  /** The motion as you drag a bar on the timeline, or as Kinora's cursor acts it out: the 3D view plays it meanwhile. */
  const [trying, setTrying] = useState<MotionFile | null>(null);
  const { flush, dock: dockRoom } = panels;
  /** Whether you use the bar on the dock now. */
  const [engaged, setEngaged] = useState(false);
  /** Whether a card of Kinora's that waits for you stands over that bar. */
  const [asks, setAsks] = useState(false);
  // Another page has its own chosen things.
  const [pageWas, setPageWas] = useState(page);
  if (pageWas !== page) {
    setPageWas(page);
    makeMove.cancel();
    if (facePick.picking?.kind === "move") facePick.stop();
  }
  /** Which step of the timeline is chosen, whose card the details panel shows. */
  const [chosenStep, setChosenStep] = useState<string | null>(null);
  /** Shows what you chose in the details panel. */
  const showDetails = () => {
    if (panels.docks && !panels.floats("details")) panels.show("details");
  };
  /** Whether the details would cover the chat you have open. */
  const chatInTheWay = chatOpen && shareStack(panels.places, "chat", "details");
  const usual = (id: "parts" | "details" | "chat") => !phone && panels.floats(id) && !panels.at[id];
  /** How far a floating card at the right steps aside for the open chat, when both stand in that corner. */
  const chatRoom = chatOpen && usual("chat") ? EDGE + motionWidth : 0;
  /** How much of the stage's right side is covered: the panels docked there, or the floating chat and look settings in their corner. */
  const besideRight = phone ? 0 : panels.right + chatRoom + (page === "look" && usual("details") ? EDGE + lookWidth : 0);
  /** The same on the left: the docked panels, or the floating parts card. */
  const besideLeft = phone ? 0 : panels.left + (tree && usual("parts") && !look.shut ? EDGE + look.width : 0);
  /** The dock at the bottom of the stage, where the chat's bar waits while the card is shut. */
  const [dock, setDock] = useState<HTMLElement | null>(null);
  /** Parts the chat marks, such as one moving group or what Claude looks at. */
  const [marked, setMarked] = useState<readonly string[]>(NO_PATHS);
  /** The parts of the material under the pointer in the Look panel. */
  const [pointed, setPointed] = useState<readonly string[]>(NO_PATHS);
  /** Counts the clicks beside the machine: each one clears everything chosen or marked, in the chat and on the timeline too. */
  const [clears, setClears] = useState(0);
  /** Chooses a part, by a click on it or on its row, and on the Model page shows its card. While you chat, the chat stays in front. */
  const choosePart = (path: string) => {
    select(path);
    if (page === "model" && !chatInTheWay) showDetails();
  };
  /** Chooses several parts, the same way. */
  const chooseAll = (next: Selection) => {
    selectAll(next);
    if (page === "model" && next.paths.length > 0 && !chatInTheWay) showDetails();
  };
  /** Selects every copy of the parts at `paths`, anywhere in the machine, also hidden ones. The tree stays where it is. */
  const selectCopies = (paths: readonly string[]) => chooseAll({ paths: copies.all(paths), lead: null });
  /** The menu line for that, while there is a copy to add. Not while a click adds parts to a move. */
  const copiesRow = (paths: readonly string[]): MenuEntry[] =>
    !makeMove.draft && copies.more(paths) ? [{ label: t("shortcuts.names.selectCopies"), icon: Group, shortcut: "selectCopies" as const, onClick: () => selectCopies(paths) }] : [];
  /** A click on the model chooses its part, and with Shift (`adds`) adds it or takes it out. Beside the machine it clears everything: no part, no marked group, no chosen step, nothing see-through. With Shift it changes nothing there. */
  const pick = (path: string | null, adds: boolean) => {
    // While you make a move, a click on a part adds it to the move or takes it away.
    if (makeMove.draft) return void (path && makeMove.toggle(path));
    if (adds) return void (path && chooseAll(withPick(selection.paths, path)));
    if (path !== null) return choosePart(path);
    select(null);
    setMarked(NO_PATHS);
    setStepMarked(NO_PATHS);
    setStepArrow(null);
    view.current?.seeThrough(null);
    setClears((count) => count + 1);
  };
  /** The card of the move you make, on the stage's right, or in the timeline's place on a phone. Away while you pick a face for it, so the hint shows. */
  const moveCard = makeMove.draft && !facePick.picking && (
    <MakeMoveCard
      key="new-move"
      draft={makeMove.draft}
      edited={makeMove.edited}
      measured={makeMove.box !== null}
      nameOf={nameOf}
      onChange={makeMove.change}
      onKind={makeMove.kind}
      onPick={() => facePick.start("move")}
      onRemove={makeMove.toggle}
      onMake={makeMove.make}
      onCancel={makeMove.cancel}
      readOnlyWhy={!canEdit ? (viewingWhy ?? t("timeline.locked.motion")) : ghost ? t("timeline.locked.answerFirst") : undefined}
    />
  );
  /** Whether that card stands at the foot of a phone's stage now, where the timeline and the tools make room for it. */
  const moveAtFoot = phone && Boolean(moveCard);
  /** The Display card's switches, saved on this computer. */
  const { choices } = useSavedChoices();
  const { counters, floorGrid: grid, motionArrows, arrowSize, motionLabels } = choices;
  const counting = Object.values(counters).some(Boolean);
  /** What the picture costs, null until the first count comes. Only counted while a counter shows. */
  const [cost, setCost] = useState<Cost | null>(null);
  /** Whether you may turn the camera below the floor, on this browser. Off until you turn it on. */
  const [belowKept, keepBelow] = useKept("km-below-floor");
  const belowFloor = belowKept === "on";
  /** How wide the grid's smallest squares are that you can see, in metres. */
  const [square, setSquare] = useState<number | null>(null);
  const modelSrc = (file: "model.glb" | "model-far.glb", made: string) => `/api/${revisionApi(`model/${file}`)}?made=${encodeURIComponent(made)}`;

  // After each read of the jobs, read the tree and the 3D model's facts while they are still
  // missing and nothing here is making them. That covers a job that ends between two reads, and a
  // teammate's screen, which never sees the builder's jobs.
  const { jobs, busy, start, cancel } = useModuleJobs(workspaceId, moduleId, async (list) => {
    const making = (kind: JobKind) => list.some((candidate) => candidate.revision === revision && candidate.kind === kind && isLive(candidate));
    if (revision && !tree && !making("scan")) setTree(revision, await api.get(revisionApi("tree"), TreeFile.nullable()));
    if (revision && !model && !making("process")) setModel(revision, await api.get(revisionApi("model"), ModelFile.nullable()));
  });
  const job = revision ? revisionJob(jobs, revision) : undefined;
  const parts = useMemo(() => (tree ? partCount(tree.nodes) : undefined), [tree]);
  const showcase = useShowcase({ view, motion: page === "motion" ? motionFile.motion : null, savedMotion: motionFile.saved, cycle: motionFile.open, motionOf: (id) => (motionFile.whole && cycleOf(motionFile.whole, id)) ?? null, onOpenCycle: openCycle, placement: placement.placed, name: module.name, saved: savedTours, lookApi, canEdit, history, ready: Boolean(shown), boxes, fasteners: hiding.fastenerGroup });
  const message = useMessage(showcase.tour.id, motionFile.open);
  useEffect(() => {
    tookShots.current = showcase.took;
    cycleTours.current = showcase;
    goesAlong.current = showcase.goAlong;
  });
  /** While the tour plays, the stage is the tour's alone: every card and bar steps aside, and nothing marks the machine. */
  const touring = showcase.player.state !== null;
  const canTour = page === "motion" && Boolean(shown) && showcase.shots.length > 0;
  useTourKey(canTour && !touring, () => showcase.play());
  const chosenPart = selected ? { path: selected, name: nameOf(selected) } : null;
  /** The tour on the timeline: its shots, and Camera view, which shows on the stage what its camera sees. */
  const cameraLine = useCameraLine({
    view,
    showcase,
    on: page === "motion" && Boolean(shown) && motionFile.motion !== null && !phone,
    selected: chosenPart,
    clears,
    nameOf,
    asked: pendingHere ? tourWaits : null,
    leads: canEdit,
    look: useMemo(() => JSON.stringify([light.chosen, background.chosen, style.chosen, materials.chosen, quality.chosen, placement.placed]), [light.chosen, background.chosen, style.chosen, materials.chosen, quality.chosen, placement.placed]),
  });
  /** What the tour's film hides. While the stage shows that, the parts tree, the menus and the keys are about the film, else about what you hid for yourself. */
  const film = useFilmHiding({ showcase, camera: cameraLine, nodes: tree?.nodes ?? NO_NODES, mine: hiding, canEdit });
  const stageHiding: ShownHiding = film.on ? film.shown : hiding;
  const onlyWords = stageHiding.only === null ? "" : wordsOf(stageHiding.only);
  useHideKeys(chosen, stageHiding, film.on, !touring);
  useShortcut("selectCopies", () => selectCopies(chosen), chosen.length > 0 && !makeMove.draft && !touring);
  useEffect(() => {
    keysForFilm(film.on);
    return () => keysForFilm(false);
  }, [film.on]);
  /** The menu of the empty stage: the camera, and the way to bring back what is hidden. */
  const cameraMenu: MenuEntry[] = [
    { label: t("shortcuts.names.fit"), icon: Fullscreen, shortcut: "fit" as const, onClick: () => view.current?.fitView() },
    { label: t("shortcuts.names.resetView"), icon: Scan, shortcut: "resetView" as const, onClick: () => view.current?.resetView() },
    ...(stageHiding.only !== null
      ? [{ label: t("model.show.rest"), icon: Eye, onClick: () => stageHiding.showOnly(null) }]
      : stageHiding.showAll && stageHiding.count > stageHiding.fasteners
        ? [{ label: stageHiding.showAllName ?? t("model.show.allParts"), icon: Eye, shortcut: "showAll" as const, onClick: stageHiding.showAll }]
        : []),
    { label: t("model.menu.lookFrom"), icon: Axis3d, sub: lookFrom(), onSub: (key) => view.current?.viewFrom(VIEW_KEYS[key]) },
    "line",
    { label: t("model.bar.belowFloor"), icon: ArrowDownFromLine, on: belowFloor, onClick: () => keepBelow(belowFloor ? "off" : "on") },
  ];
  const fitChosen = () => view.current?.fitParts(chosen);
  const isOnly = hiding.only !== null && samePaths(hiding.only, chosen);
  const allHidden = chosen.every(stageHiding.isHidden);
  const allFasteners = chosenFasteners?.every((one) => one.fastener);
  /** The menu while several parts are selected: only what works for all of them, in the groups of `menuOf`. */
  const allOnPage: MenuEntry[] = [
    ...(page === "model" ? [{ label: t("model.menu.material"), icon: Palette, href: lookHref(workspaceId, moduleId, asked) }] : []),
    ...(page === "look" ? [{ label: t("model.menu.changeMaterial"), icon: Palette, onClick: showDetails }] : []),
    ...(chosenFasteners && page === "model" ? [{ label: t(allFasteners ? "model.menu.notFasteners" : "model.menu.markFasteners"), icon: Bolt, onClick: () => void fasteners.mark(chosen, !allFasteners) }] : []),
    ...(canMake && !makeMove.draft && !chosen.every((path) => beltOrGroupOf(path)) ? [{ label: t("model.menu.makeMove"), icon: Move, guide: "add-motion", onClick: () => startMove(chosen) }] : []),
  ];
  const allMenu: MenuEntry[] | undefined = several
    ? [
        { label: t("shortcuts.names.fit"), icon: Fullscreen, shortcut: "fit" as const, disabled: allHidden, onClick: fitChosen },
        { label: t(isOnly ? "model.show.rest" : "model.show.only"), icon: Focus, shortcut: "showOnly" as const, disabled: film.on, onClick: () => hiding.showOnly(isOnly ? null : chosen) },
        ...hideRows(chosen, { label: t(allHidden ? "model.show.show" : "model.show.hide"), icon: allHidden ? Eye : EyeOff, shortcut: "hide" as const, onClick: () => hiding.toggle(chosen) }),
        ...copiesRow(chosen),
        ...(allOnPage.length > 0 ? ["line" as const, ...allOnPage] : []),
        ...(canEdit && shown ? ["line" as const, { label: t("model.menu.addToChat"), icon: MessageSquarePlus, shortcut: "addToChat" as const, onClick: () => addToChat(chosen) }] : []),
      ]
    : undefined;
  const treeHandle = useRef<TreeHandle>(null);
  /** Lists every part the film hides in the parts tree: in the shot with the id `shot`, or in the shot at the playhead. The stage has to show the film for that. */
  const findHidden = (shot?: string) => {
    if (shot !== undefined && (!film.on || film.shotNow() !== shot)) cameraLine.open(shot);
    cameraLine.setMode("camera");
    treeHandle.current?.showHidden();
  };
  /** Adds a shot of a part, and lets go of the part: the film shows it as it is, not marked. */
  const filmPart = (path: string, follows: boolean) => {
    if (cameraLine.filmThing({ id: path, name: nameOf(path) }, follows)) select(null);
  };
  /** Camera view: the film's picture has the free part of the stage, and what floats over it steps aside. */
  const filming = cameraLine.mode === "camera" && !touring;
  /** How wide the panels at each side are now, for everything that keeps to the stage's free part. */
  const [left, right] = touring ? [0, 0] : [panels.left + panels.nav, panels.right];
  const free = (panels.box?.width ?? 1388) - left - right;
  const names = panelNames(page !== "motion" ? page : makeMove.draft ? "move" : cameraLine.chosenShot ? "shot" : "motion");
  const grips = usePanelGrips(panels, stageBox, names);
  /** The module's name stands on top of the parts while they are open at the left. */
  const nameDocked = panels.docks && panels.sides.left.open && !touring;
  const tools = useRef<HTMLDivElement>(null);
  const toolsWide = useBox(tools, Boolean(shown))?.width ?? 280;
  const ask = askPlace({ wide: free, left, tools: toolsWide });
  /** How much the floating cards take of the free part's sides: the parts, and the chosen shot or step beside the open chat. */
  const floatLeft = tree && usual("parts") && !filming ? EDGE + look.width : 0;
  const floatRight = chatRoom + (usual("details") && (cameraLine.chosenShot ?? chosenStep) ? EDGE + DETAILS_WIDTH : 0);
  /** What lies round the film's picture: the panels, the bars along the top and the foot, and a gap. */
  const filmArea = { left: left + floatLeft + EDGE, right: right + floatRight + EDGE, top: TOP_ROOM + (version || otherFile || newer ? NOTE_ROOM : 0), bottom: dockRoom + FOOT_ROOM + ask.lift };
  /** How high what waits over the timeline may be: a card of Kinora's with much in it scrolls inside, and stays under the bar at the top. */
  const askHigh = panels.box ? Math.max(LEAST_ASK, panels.box.height - filmArea.top - dockRoom - ask.lift - EDGE) : undefined;
  /** How the small picture of what the tour's camera sees stands in Free view: under the bars at the top, smaller in a narrow free part. */
  const picture = free - floatLeft - floatRight < LEAST_FOR_PICTURE ? null : { top: filmArea.top, width: free - floatLeft - floatRight < 900 ? 208 : 240 };

  /** The look settings: with their own title row in a panel, or without in a phone's drawer. */
  const lookSettings = (titled: boolean) => (
    <LookPanel
      light={light.chosen}
      onLight={light.change}
      background={background.chosen}
      onBackground={background.change}
      style={style.chosen}
      onStyle={style.change}
      materials={materials.chosen}
      onMaterials={materials.change}
      found={found}
      selected={chosen}
      selectedName={chosenWords}
      copies={copies}
      onFactoryHandles={setFactoryHandles}
      quality={quality.chosen}
      onQuality={quality.change}
      drawn={drawn}
      onPointMaterial={setPointed}
      state={lookState}
      viewingWhy={viewingWhy}
      titled={titled}
      closeHref={modelHref(workspaceId, moduleId, asked)}
    />
  );
  const chatPanel = (titled: boolean) => (
    <ViewsProvider value={{ views: views.chosen, view, ...(canEdit && { onChange: views.change }) }}>
      <TourProvider
        value={{
          all: showcase.all,
          open: showcase.tour.id,
          lineOf: showcase.lineOf,
          sent: showcase.sent,
          play: (shots, first, hides) => showcase.player.play(shots, first, showcase.filmedWith(hides ?? null)),
          ...(canEdit && { add: showcase.addOfKinora, remove: showcase.remove }),
        }}
      >
      <MotionPanel
        workspaceId={workspaceId}
        moduleId={moduleId}
        view={view}
        message={message}
        onMark={setMarked}
        titled={titled}
        open={phone ? phoneChat : chatOpen}
        onOpen={() => {
          if (!phone) return panels.show("chat");
          // One drawer at a time: a part you add to the chat comes from the other one.
          setPhoneParts(false);
          setPhoneChat(true);
        }}
        onClose={() => (phone ? setPhoneChat(false) : panels.hide("chat"))}
        dock={phone ? null : dock}
        onEngage={setEngaged}
        onAsks={setAsks}
        onProposals={setProposals}
        handle={chat}
        names={voiceNames}
        clears={clears}
        motion={motionFile.motion}
        cycle={cycle}
        onAct={onAct}
        onPending={setPending}
        listed={tree?.nodes}
        onRefs={onRefs}
        onAddMotion={
          canMake && !makeMove.draft
            ? () => {
                setPhoneChat(false);
                startMove(chosen);
              }
            : undefined
        }
      />
      </TourProvider>
    </ViewsProvider>
  );
  const selectedPart = page === "model" && tree && revision && shown && (several ? (
    <SelectedParts
      nodes={tree.nodes}
      paths={chosen}
      title={chosenWords}
      materialHref={lookHref(workspaceId, moduleId, asked)}
      hidden={chosen.every(hiding.isHidden)}
      only={isOnly}
      fasteners={chosenFasteners}
      onMark={(fastener) => fasteners.mark(chosen, fastener)}
      onHide={() => hiding.toggle(chosen)}
      onOnly={() => hiding.showOnly(isOnly ? null : chosen)}
      onFit={fitChosen}
      onClear={() => select(null)}
    />
  ) : selected !== null && (
    <SelectedPart
      nodes={tree.nodes}
      path={selected}
      revision={revision}
      materialHref={lookHref(workspaceId, moduleId, asked)}
      hidden={hiding.isHidden(selected)}
      only={isOnly}
      fastener={fasteners.factsOf(selected)}
      onMark={canEdit ? (fastener) => fasteners.mark([selected], fastener) : undefined}
      onCopies={() => selectCopies([selected])}
      onHide={() => hiding.toggle([selected])}
      onOnly={() => hiding.showOnly(isOnly ? null : [selected])}
      onFit={() => view.current?.fitPart(selected)}
      onClear={() => select(null)}
    />
  ));
  const partsTree = tree && revision && (
    <TreePlace nodes={tree.nodes} revision={revision} phone={phone} drawerOpen={phoneParts} onDrawer={setPhoneParts} away={touring} look={look} change={changeLook} selection={selection} onSelect={makeMove.draft ? makeMove.toggle : choosePart} onSelectAll={makeMove.draft ? undefined : chooseAll} allMenu={allMenu} hintsRest={chosen.length === 0 || isOnly} chosenWords={chosenWords} onlyWords={onlyWords} onShow={() => panels.show("parts")} hiding={stageHiding} hideIn={film.on && film.canEdit && <HideIn film={film} />} hideRows={hideRows} handle={treeHandle} fasteners={fasteners} canEdit={canEdit} menuOf={menuOf} copiesRow={copiesRow} kindOf={kindOf} />
  );
  const readingTree = !phone && revision && !tree && (tree === undefined || (job && isLive(job)));

  // What floats on the stage keeps to its free part: beside the panels and above the timeline. Each is moved by itself, as a
  // variable on the stage would make the browser work out everything on it anew with each move of an edge.
  const keepRight = { transform: `translate(${-right}px, ${-dockRoom}px)` };

  /** The parts marked in the 3D view, beside the selected one: those of a new motion, of the chat or of the chosen step. */
  const markedNow = touring ? NO_PATHS : makeMove.draft?.parts ?? (pointed.length > 0 ? pointed : (phone ? phoneChat : chatOpen) && (marked.length > 0 || !panels.fronts.has("details")) ? marked : stepMarked);
  return (
    <div ref={stageBox} style={backdrop.style} className="stage-floor @container/stage absolute inset-0 overflow-clip max-md:top-band">
      {/* The grid waits on any background while the model opens, in lines that suit it, and goes as the model comes. Once it shows, the 3D view draws its own. */}
      <motion.div
        aria-hidden
        className="stage-grid pointer-events-none absolute inset-0"
        style={backdrop.style && ({ "--line-stage": backdrop.dark ? "var(--line-on-dark)" : "var(--line-on-light)" } as CSSProperties)}
        initial={false}
        animate={{ opacity: shown && (grid || backdrop.style) ? 0 : 1 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
      />
      {model && revision && (
        <motion.div className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: shown ? 1 : 0 }} transition={{ duration: 0.4, ease: "easeOut" }}>
          <ModelPreview
            src={modelSrc("model.glb", model.madeAt)}
            far={modelSrc("model-far.glb", model.madeAt)}
            triangles={model.counts.triangles}
            ref={view}
            label={t("model.preview", { revision })}
            dark={backdrop.dark}
            backdrop={backdrop.scene}
            floor={backdrop.floor}
            factory={backdrop.factory}
            factoryHandles={page === "look" && factoryHandles}
            onFactorySpace={(space) => background.change({ ...background.chosen, factory: { ...background.chosen.factory, space } })}
            placement={placement.placed}
            cut={touring || filming ? null : section.cut}
            onCut={section.onCut}
            cutHandle={section.editing && !facePick.picking}
            pickFace={facePick.picking?.kind}
            onFacePick={facePick.onPick}
            onFaceHover={facePick.onHover}
            light={light.chosen}
            quality={quality.chosen}
            style={styledBy(style.chosen)}
            paper={backdrop.paper}
            rays={traces ? loadRays : undefined}
            onRays={setRays}
            materials={materials.chosen}
            onMaterials={setFound}
            onDrawn={setDrawn}
            covered={touring ? 0 : besideLeft}
            coveredRight={touring ? 0 : besideRight}
            coveredBottom={touring ? 0 : moveAtFoot ? (panels.box?.height ?? 0) / 2 : dockRoom}
            grid={grid}
            arrows={motionArrows ? arrowSize : null}
            arrowChoices={arrowChoices.chosen}
            labels={motionLabels && !touring && !filming}
            belowFloor={belowFloor}
            selected={touring ? NO_PATHS : chosen}
            marked={markedNow}
            hidden={hiding.hidden}
            motion={page === "motion" ? ((ghost ? undefined : makeMove.preview?.motion) ?? trying ?? ghost ?? motionFile.motion) : null}
            motionOf={`${moduleId}/${revision}`}
            arrow={page === "motion" && (!chatOpen || panels.fronts.has("details")) && !touring ? ((ghost ? undefined : makeMove.preview?.arrow) ?? stepArrow) : null}
            pins={touring ? NO_PINS : pins}
            onMiddles={measuredGroups}
            onSizes={measured}
            onPick={pick}
            onMenu={(path, at) => {
              // One of several selected keeps them: the menu is about them all.
              const all = path !== null && several && isUnder(new Set(chosen), path);
              if (path !== null && !all) select(path);
              setStageMenu({ path, at, all });
            }}
            onSquare={setSquare}
            onState={setPreview}
            onCost={counting ? setCost : undefined}
            className="size-full touch-none"
          />
        </motion.div>
      )}
      {page === "motion" && shown && !phone && !touring && motionFile.motion && (
        <CameraStage view={view} camera={cameraLine} said={film.said} look={showcase.look} sky={showcase.sky} area={filmArea} canEdit={canEdit && !viewingWhy} asks={cameraLine.waiting && asks ? ASK_ROOM : 0} writing={engaged && !chatOpen} picture={picture} />
      )}
      {!shown && <Waiting tone={backdrop.style ? (backdrop.dark ? "dark" : "light") : undefined}>{waitingText({ revision, tree, model, preview, job, canEdit, busy, start, overview: moduleHref(workspaceId, moduleId), ofVersion: Boolean(version) })}</Waiting>}
      <Away away={touring}>
      {/* A saved version has nothing to undo, no chat and no version to save: those all act on the module as it is now. */}
      <StageNav workspace={workspace} module={module} shown={{ version, revision, on: module.revision, revisions, versions, onRead: readVersions }} current={page} left={left} right={right} docked={nameDocked ? panels.sides.left.covers : null} free={free} edit={!phone && !viewingWhy && <UndoRedo history={history} />}>
        <div style={phone ? undefined : { maxWidth: free - 2 * EDGE }} className={cn("on-stage flex items-center gap-2", !phone && "min-w-0")}>
          {phone && !viewingWhy && <ChatButton open={phoneChat} onToggle={() => setPhoneChat(!phoneChat)} />}
          {revision && !otherFile && <ShareButton small={free < 940} workspaceId={workspaceId} moduleId={moduleId} name={module.name} versions={versions} onRead={readVersions} shown={version?.id ?? null} hid={film.mine.hides} on={cycle} off={newer ? t("builder.newer.detail") : undefined} />}
          {page === "motion" && <OpenDesign workspaceId={workspaceId} moduleId={moduleId} small={free < 940} />}
          <BuilderChip size="default" saveVersion={!viewingWhy} />
        </div>
      </StageNav>
      </Away>
      <PartMenu
        anchor={stageMenu?.at ?? null}
        title={stageMenu?.path ? (stageMenu.all ? chosenWords : titleOf(stageMenu.path)) : undefined}
        entries={stageMenu ? (stageMenu.path === null ? cameraMenu : stageMenu.all && allMenu ? allMenu : menuOf(stageMenu.path)) : []}
        onClose={() => setStageMenu(null)}
      />
      {/* Where the chat's bar waits, for as long as the chat itself doesn't show: in the middle of the free part, or between the cube and the tools where that is narrow. */}
      {shown && !phone && (
        <div style={{ transform: `translate(${ask.x}px, ${-dockRoom - ask.lift}px)` }} className={cn("flow pointer-events-none absolute bottom-3 left-0 flex w-0 flex-col items-center", ((job && isLive(job)) || touring) && "invisible")}>
          <div ref={setDock} data-guide="foot" style={{ width: ask.room, maxHeight: askHigh }} className="flex justify-center" />
        </div>
      )}
      {/* The note of a saved version shows from the start, before the model is drawn, and also when there is none to draw. */}
      {(shown || version || otherFile || newer) && !touring && (
        <div style={{ transform: `translateX(${Math.round((left - right) / 2)}px)` }} className={cn(STAGE_TOP, "flow")}>
          {version && <ViewingBanner version={version} now={modulePageHref(page, workspaceId, moduleId)} same={versions === undefined || versions.live === version.id} />}
          {otherFile && <OtherFileNote revision={otherFile} now={modulePageHref(page, workspaceId, moduleId)} />}
          {newer && !version && !otherFile && <NewerNote found={module.newer} />}
          {shown && facePick.picking && <PickHint picking={facePick.picking} onStop={facePick.stop} />}
          {shown && section.editing && !facePick.picking && (
            <SectionCard cut={section.cut} onChange={section.onCut} onPick={() => facePick.start("cut")} onRemove={section.remove} onCancel={section.cancel} onDone={section.done} />
          )}
          {shown && traces && rays.state !== "off" && !section.editing && !facePick.picking && <RaysNote rays={rays} why={chosen.length > 0 || markedNow.length > 0 ? "selected" : section.cut ? "cut" : factoryHandles ? "factory" : undefined} onSave={() => void saveRays()} />}
          {shown && page === "look" && lookState === "trying" && !canEdit && !facePick.picking && (
            <div role="status" className={cn(STAGE_NOTE, "whitespace-nowrap")}>
              {t("model.trying.note", { why: viewingWhy ?? t("model.trying.onlyBuilder") })}
              <Button
                variant="raised"
                size="sm"
                onClick={() => {
                  for (const choice of lookChoices) choice.reset();
                }}
              >
                {t("model.trying.reset")}
              </Button>
            </div>
          )}
        </div>
      )}
      {shown && (
        <Away away={(!phone && engaged && ask.overTools) || touring || filming || moveAtFoot}>
          <StageTools
            box={tools}
            style={keepRight}
            lead={phone && !viewingWhy && <UndoRedo history={history} />}
            view={view}
            selected={chosen}
            views={views.chosen}
            belowFloor={belowFloor}
            onBelowFloor={(on) => keepBelow(on ? "on" : "off")}
          >
            <Tool label={t("model.section.name")} render={<Button data-guide="section" variant="quiet" size="icon-sm" aria-pressed={!filming && (section.editing || section.cut !== null)} onClick={() => {
              // The tour shows the machine whole, so a cut shows in Free view.
              if (!filming) return toggleSection();
              cameraLine.setMode("free");
              if (section.cut === null) toggleSection();
            }} />}>
              <ScissorsLineDashed size={16} />
            </Tool>
            <ViewsCard views={views.chosen} canEdit={canEdit} onChange={views.change} view={view} />
            {/* The tour plays the motion, so it plays on Motion. Shots are only made there: here the motion alone says there is a tour, unless the open one is empty. */}
            {page !== "motion" && motionFile.motion && showcase.own?.length !== 0 && (
              <Tool label={t("model.bar.playTour")} render={<Button variant="quiet" size="icon-sm" nativeButton={false} render={<Link href={`${modulePageHref("motion", workspaceId, moduleId, viewing)}&${TOUR_PLAY}`} />} />}>
                <Clapperboard size={16} />
              </Tool>
            )}
            {page === "motion" && shown && motionFile.motion && (
              <Tool label={t("model.bar.playTour")} shortcut="tour" render={<Button variant="quiet" size="icon-sm" disabled={!canTour} onClick={() => showcase.play()} />}>
                <Clapperboard size={16} />
              </Tool>
            )}
            <PlacementCard chosen={placement.chosen} placed={placement.placed} onChange={(change) => void placement.change(change)} onPick={facePick.start} view={view} />
            <DisplayMenu counts smallParts={{ under: hiding.smaller, hidden: hiding.small, onChange: hiding.hideSmaller }} onMotion={page === "motion"} />
          </StageTools>
        </Away>
      )}
      {shown && (
        <div style={{ transform: `translate(${left}px, ${-dockRoom}px)` }} className={cn("flow pointer-events-none absolute bottom-3 left-3 max-md:bottom-16", (touring || filming) && "invisible")}>
          <div style={phone ? undefined : { transform: `translateY(${-ask.cubeLift}px)` }} className="flow">
            <Away away={moveAtFoot || (!phone && ((engaged && ask.overCube) || (asks && ask.cardOverCube)))}>
              <div className="flex flex-col items-start gap-2">
                <ViewCube view={view} dark={backdrop.dark} glass={choices.seeThrough} className="pointer-events-auto ml-2" />
                <Readouts square={square} cost={counting ? cost : undefined} counters={counters} />
              </div>
            </Away>
          </div>
        </div>
      )}
      {/* On a phone the panels are drawers, and what you chose is a card under the bar. */}
      {phone && (
        <>
          {/* Their buttons stand over the tools, so none covers another. */}
          <div style={keepRight} className="flow absolute right-3 bottom-16 flex gap-2">
            <Away away={touring || moveAtFoot}>{partsTree}</Away>
            {page === "look" && shown && (
              <Away away={touring}>
                <StageDrawer label={t("pages.look")} close={t("model.panels.closeLook")} trigger={t("pages.look")} title={<LookTitle />}>
                  {lookSettings(false)}
                </StageDrawer>
              </Away>
            )}
          </div>
          {selectedPart && (
            <Away away={touring}>
              <div className="absolute top-14 right-3 flex w-72 max-w-[calc(100%-1.5rem)] flex-col">{selectedPart}</div>
            </Away>
          )}
          {chatHere && (
            <StageDrawer label={t("model.panels.chat")} close={t("model.panels.closeChat")} title={<h2 className={CARD_TITLE}>{t("model.panels.chat")}</h2>} open={phoneChat} keeps onOpenChange={setPhoneChat}>
              {chatPanel(false)}
            </StageDrawer>
          )}
        </>
      )}
      {/* On a desk each panel is one element wherever it stands, on a side or floating, so what is in it goes on as it moves. */}
      {!phone && (
        <>
          {(["left", "right"] as const).map((side) => (
            <PanelSide key={side} side={side} panels={panels} names={names} grips={grips} here={(id) => id !== "chat" || chatHere} shown={!touring} />
          ))}
          {(partsTree || readingTree || !panels.floats("parts")) && (
            <PanelFrame
              id="parts"
              label={t("model.tree.name")}
              panels={panels}
              place={grips.place("parts")}
              shown={!touring && !(filming && panels.floats("parts"))}
              float={{ corner: { top: 60, left: EDGE }, width: look.width, range: TREE_WIDTH, onWidth: (width) => changeLook({ width }), resize: t("model.panels.resizeTree") }}
            >
              {partsTree || (readingTree ? <TreeSkeleton /> : <EmptyPanel title={t("model.empty.parts")}>{t("model.empty.partsDetail")}</EmptyPanel>)}
            </PanelFrame>
          )}
          <PanelFrame
            id="details"
            label={page === "look" ? t("pages.look") : undefined}
            panels={panels}
            place={grips.place("details")}
            shown={!touring && (page !== "look" || Boolean(shown) || !panels.floats("details"))}
            float={page === "look" ? { corner: { top: 60, right: EDGE }, aside: chatRoom, width: lookWidth, range: LOOK_WIDTH, onWidth: setLookWidth, resize: t("model.panels.resizeLook") } : { corner: { top: 60, right: EDGE }, aside: chatRoom, bare: true }}
          >
            {page === "look" && shown && lookSettings(true)}
            {page === "model" && (selectedPart || (!panels.floats("details") && <EmptyPanel title={t("model.empty.part")}>{t("model.empty.partDetail")}</EmptyPanel>))}
            {page === "motion" && (
              <>
                {!panels.floats("details") && !(motionFile.motion && (cameraLine.chosenShot ?? chosenStep)) && !moveCard && (
                  <EmptyPanel title={t("model.empty.step")}>{t(motionFile.motion ? "model.empty.stepDetail" : "model.empty.motionDetail")}</EmptyPanel>
                )}
                <div ref={setCardPlace} className={cn("flex min-h-0 flex-col", panels.floats("details") ? "items-end" : "absolute inset-0")}>
                  <PanelProvider value={grips.place("details")}>
                    <AnimatePresence>{shown && moveCard}</AnimatePresence>
                  </PanelProvider>
                </div>
              </>
            )}
          </PanelFrame>
          {chatHere && (
            <PanelFrame
              id="chat"
              label={t("model.panels.chat")}
              panels={panels}
              place={{
                ...grips.place("chat"),
                onFold: () => {
                  barMoves();
                  panels.hide("chat");
                },
              }}
              shown={!touring}
              float={{ corner: { top: 60, right: EDGE }, width: motionWidth, range: MOTION_WIDTH, onWidth: setMotionWidth, resize: t("model.panels.resizeChat"), tall: true, open: chatOpen }}
            >
              {chatPanel(true)}
            </PanelFrame>
          )}
        </>
      )}
      {page === "motion" && shown && motionFile.motion && (
        <DockPlace nav={panels.nav} flush={flush} away={touring || moveAtFoot}>
          <TimelineDock
            view={view}
            state={motionFile}
            cycles={cycles}
            onAskCycle={chatHere ? () => chat.current?.write(t("timeline.cycles.askWords")) : undefined}
            canEdit={canEdit}
            viewingWhy={viewingWhy}
            cardPlace={cardPlace}
            cardPanel={grips.place("details")}
            onChosen={setChosenStep}
            onOpenCard={showDetails}
            flush={flush}
            names={panels.sides.left.used ? Math.min(420, panels.sides.left.open ? panels.sides.left.covers : panels.sides.left.width) : undefined}
            middles={middles}
            boxes={boxes}
            onAsk={(about) => chat.current?.ask(about)}
            onAskTour={() => chat.current?.write(tourWords())}
            showcase={showcase}
            camera={cameraLine}
            film={film}
            onFindHidden={partsTree && !panels.floats("parts") ? findHidden : undefined}
            part={chosenPart}
            kinora={{ ghost, pending: pendingHere ? pending.steps : null, acts }}
            clears={clears}
            onMark={setStepMarked}
            onArrow={setStepArrow}
            arrows={arrowChoices.chosen}
            {...(canEdit && { onArrows: arrowChoices.change })}
            {...(canEditMotion && { onEdit: editRow })}
            onTrying={setTrying}
            phone={phone}
            onHeight={setDockHeight}
          />
        </DockPlace>
      )}
      {/* On a phone the card of a move takes the timeline's place, so the machine stays in sight over it and a tap still adds a part. */}
      {phone && shown && <AnimatePresence>{moveCard && <div key="new-move" className="pointer-events-none absolute inset-x-3 bottom-3 flex h-1/2 flex-col justify-end *:w-full">{moveCard}</div>}</AnimatePresence>}
      {!phone && grips.layer}
      <AnimatePresence>
        {touring && (
          <Showcase
            key="showcase"
            tour={showcase.player}
            look={showcase.look}
            onLook={showcase.changeLook}
            name={module.name}
            timing={showcase.timing}
            stepWords={showcase.stepWords}
            partsOf={showcase.shotParts}
            view={view}
            stage={stageBox}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {job && isLive(job) && (
          <motion.div
            key={job.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            style={{ marginLeft: phone ? undefined : Math.round((left - right) / 2) }}
            className="float absolute inset-x-3 bottom-3 md:left-1/2 md:w-96 md:-translate-x-1/2 max-md:bottom-16"
          >
            <ProcessingCard job={job} parts={parts} canCancel={canEdit} busy={busy} onCancel={() => cancel(job.id)} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The icons of the panels. Each is made once here: made anew, it would be another icon to React. */
const PARTS_ICON = still(ListTree);
const DETAILS_ICONS = { model: still(Box), look: still(Palette), motion: still(ChartNoAxesGantt), move: still(Move), shot: still(Clapperboard) };
const DETAILS_NAMES = { model: "model.panels.part", look: "pages.look", motion: "model.panels.step", move: "model.panels.motion", shot: "model.panels.shot" } as const;
/**
 * What the panels are called on each page: the details are of a part, of the look or of a step. On Motion the
 * card of a motion you add or edit (`move`), or of a chosen shot of the tour (`shot`), stands in the step's place.
 */
const panelNames = (on: keyof typeof DETAILS_NAMES): PanelNames => ({
  parts: { label: t("model.panels.parts"), icon: PARTS_ICON },
  details: { label: t(DETAILS_NAMES[on]), icon: DETAILS_ICONS[on] },
  chat: { label: t("model.panels.chat"), icon: SparklesIcon },
});

/** What the bar along the top of the stage takes, a note under it and the bars at its foot, with the gaps round them. */
const [TOP_ROOM, NOTE_ROOM, FOOT_ROOM] = [60, 44, 62];
/** How wide the floating card of a step or a shot is, and the least free part that has room for the tour's small picture. */
const [DETAILS_WIDTH, LEAST_FOR_PICTURE] = [300, 560];

/** The chat's bar as it waits and wide open: its width. And the room the readouts and the cube over them take at the stage's left. */
const ASK_WIDE = 340;
const ASK_OPEN = 560;
/** How wide a card of Kinora's that waits for you is, over that bar. */
const ASK_CARD = 420;
/** The least height it gets, with the bar under it: its title, its buttons and a line or two between them. */
const LEAST_ASK = 220;
const READOUTS = 96;
const CUBE = 188;
/** How tall a bar at the stage's foot is, with the gap over it. */
const FOOT_BAR = 44;
/**
 * Where the middle of the chat's bar stands, from the stage's left: in the middle of the free part,
 * or, where that would touch the tools, between them and the readouts. In a narrower stage it is
 * lifted over the tools (`lift`), and the cube with its readouts over both (`cubeLift`), or over the bar alone where the two
 * would touch. `room` is how wide it may open.
 * Open, it then covers the tools (`overTools`) or the cube (`overCube`), which step aside. So does the cube for a card over the bar (`cardOverCube`).
 */
function askPlace({ wide, left, tools }: { wide: number; left: number; tools: number }) {
  const middle = left + wide / 2;
  const end = left + wide - EDGE - tools - EDGE;
  const start = left + EDGE + READOUTS;
  const fits = end - start >= ASK_WIDE;
  const x = Math.round(fits ? Math.min(middle, end - ASK_WIDE / 2) : middle);
  const room = Math.round(2 * Math.min(x - left - EDGE, left + wide - EDGE - x));
  const half = Math.min(ASK_OPEN, room) / 2;
  const meetsCube = x - ASK_WIDE / 2 < left + CUBE;
  return { x, lift: fits ? 0 : FOOT_BAR, cubeLift: fits ? (meetsCube ? FOOT_BAR : 0) : 2 * FOOT_BAR, room, overTools: x + half > end || !fits, overCube: x - half < left + CUBE, cardOverCube: x - Math.min(ASK_CARD, room) / 2 < left + CUBE };
}

/** One file of the current revision: undefined until read, then the file, or null while it is missing. */
function useRevisionFile<T>(revision: string | null): [T | null | undefined, (revision: string, file: T | null) => void] {
  const [read, setRead] = useState<{ revision: string; file: T | null }>();
  return [read && read.revision === revision ? read.file : undefined, (of, file) => setRead({ revision: of, file })];
}

type WaitingInput = {
  revision: string | null;
  tree: TreeFile | null | undefined;
  model: ModelFile | null | undefined;
  preview: PreviewState;
  job: ModuleJob | undefined;
  canEdit: boolean;
  busy: boolean;
  start: (kind: JobKind, revision: string) => void;
  overview: string;
  /** The stage shows a saved version: one with no STEP file lost it, as nothing else stands in. */
  ofVersion: boolean;
};

/** What the empty stage says, and the one thing you can do about it. */
function waitingText({ revision, tree, model, preview, job, canEdit, busy, start, overview, ofVersion }: WaitingInput): Wait {
  if (!revision && ofVersion) return { icon: FileBox, title: t("model.waiting.versionGone"), detail: t("model.waiting.versionGoneDetail") };
  if (!revision) {
    return {
      icon: FileBox,
      title: t("machine.noStepFile"),
      detail: t("model.waiting.noFileDetail"),
      action: (
        <Link href={overview} className={buttonVariants({ variant: "raised", size: "sm" })}>
          <span>{t("model.waiting.toOverview")}</span>
        </Link>
      ),
    };
  }
  const button = (label: string, kind: JobKind) =>
    canEdit && (
      <ActionButton icon={RefreshCWIcon} variant="raised" size="sm" disabled={busy} onClick={() => start(kind, revision)}>
        {label}
      </ActionButton>
    );
  if (job?.state === "failed") {
    const title = t(job.kind === "scan" ? "model.waiting.treeFailed" : "model.waiting.stopped");
    return { icon: TriangleAlert, title, detail: job.error?.message ?? "", action: button(t("common.tryAgain"), job.kind) };
  }
  if (tree === null && !job) {
    return canEdit
      ? { icon: ListTree, title: t("model.waiting.onItsWay"), detail: t("model.waiting.treeNotRead", { revision }), action: button(t("model.waiting.readTree"), "scan") }
      : { icon: ListTree, title: t("model.waiting.onItsWay"), detail: t("model.waiting.treeByBuilder", { revision }) };
  }
  if (model && preview === "failed") {
    return {
      icon: MonitorX,
      title: t("model.waiting.cannotOpen"),
      detail: t("model.waiting.cannotOpenDetail"),
      action: (
        <ActionButton icon={RefreshCWIcon} variant="raised" size="sm" onClick={() => window.location.reload()}>
          {t("model.waiting.reload")}
        </ActionButton>
      ),
    };
  }
  if (model) return { icon: LoaderCircle, busy: true, title: t("model.waiting.opening"), detail: "" };
  if (job?.step) return { icon: LoaderCircle, busy: true, title: t("model.waiting.onItsWay"), detail: stepText(job.step) };
  if (job) return { icon: LoaderCircle, busy: true, title: t("model.waiting.onItsWay"), detail: job.state === "waiting" ? t("workspace.processing.waiting") : "" };
  if (tree && model === null) {
    return canEdit
      ? { icon: Box, title: t("model.waiting.noModel"), detail: t("model.waiting.notProcessed", { revision }), action: button(t("workspace.status.process"), "process") }
      : { icon: Box, title: t("model.waiting.noModel"), detail: t("model.waiting.modelByBuilder", { revision }) };
  }
  return { icon: LoaderCircle, busy: true, title: t("model.waiting.onItsWay"), detail: "" };
}

/** What the stage says while it has no 3D view: an icon, a title, a line or two, and maybe a button. `busy` turns the icon while work runs. */
type Wait = { icon: LucideIcon; busy?: boolean; title: string; detail: string; action?: ReactNode };

/**
 * The stage's message while it has no 3D view, in the middle: the icon, then the title and its
 * line, set close as one block, then the button a little apart. Lines are balanced, so a long
 * one breaks into even halves, never one word alone.
 */
function Waiting({ tone, children: { icon: Icon, busy = false, title, detail, action } }: { tone?: "light" | "dark"; children: Wait }) {
  // On a background that is dark or light whatever the theme, the words take its tone, so they still read.
  const words = tone && ({ color: `var(--ink-on-${tone})`, "--foreground": `var(--ink-on-${tone})`, "--muted-foreground": `var(--ink-muted-on-${tone})` } as CSSProperties);
  return (
    <div style={words || undefined} className="pointer-events-none absolute inset-0 grid place-items-center p-gutter">
      <div role="status" className="pointer-events-auto flex max-w-md flex-col items-center gap-4 text-center">
        <Icon aria-hidden size={24} strokeWidth={1.5} className={cn("text-muted-foreground", busy && "animate-spin motion-reduce:animate-none")} />
        <div className="flex flex-col gap-1.5">
          <p className="font-heading text-base font-semibold tracking-tight text-balance">{title}</p>
          {detail && <p className="text-[13px] leading-5 text-balance text-muted-foreground">{detail}</p>}
        </div>
        {action}
      </div>
    </div>
  );
}

/**
 * H hides the selected parts, or shows them when all are hidden, and Shift+H shows every hidden part.
 * I shows only the selected parts, or the rest again when they already show alone or nothing is
 * selected: that is yours alone, so it does nothing while the stage shows the film (`film`), which H and Shift+H then
 * change. Nothing of it while not `on`, nor while you type in a text field, nor while a menu or dialog is open, which takes the keys.
 */
function useHideKeys(selected: readonly string[], hiding: ShownHiding, film: boolean, on: boolean) {
  useStageKey((key, event) => {
    if (!on) return;
    if (key === "i" && !event.shiftKey && !film) hiding.showOnly(selected.length === 0 || (hiding.only !== null && samePaths(hiding.only, selected)) ? null : selected);
    else if (key !== "h") return;
    else if (event.shiftKey) hiding.showAll?.();
    else if (selected.length > 0) hiding.toggle?.(selected);
  });
}

const NOT_POINTED: { refs: readonly ChosenRef[]; lit: number | null } = { refs: [], lit: null };
/** No pins: while the tour plays, nothing stands on the machine. */
const NO_PINS: readonly { n: number; paths: readonly string[]; lit: boolean }[] = [];

/** S starts the showcase tour while `on`, anywhere on the page but in a field or an open menu. The tour hears its own keys once it plays. */
function useTourKey(on: boolean, start: () => void) {
  const press = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "s" && event.key !== "S") return;
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || typing(event.target) || menuOpen()) return;
    event.preventDefault();
    start();
  });
  useEffect(() => {
    if (!on) return;
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, [on]);
}

/** A adds the selected parts to the chat. Not while you type in a text field, nor while a menu or dialog is open, which takes the keys. */
function useAddKey(selected: readonly string[], add: (paths: readonly string[]) => void) {
  useStageKey((key, event) => {
    if (key !== "a" || event.shiftKey || selected.length === 0) return;
    event.preventDefault();
    add(selected);
  });
}

/** Hears a key pressed on the stage, Shift or not, by its lowercase name: never while you type in a text field, nor while a menu or dialog is open, which takes the keys. */
function useStageKey(press: (key: string, event: KeyboardEvent) => void) {
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || typing(event.target) || menuOpen()) return;
    press(event.key.toLowerCase(), event);
  });
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** The sides the number keys look from, as rows of the empty stage's menu. */
const lookFrom = (): MenuEntry[] => (["front", "back", "left", "right", "top", "bottom"] as const).map((side, at) => ({ label: t(`model.sides.${side}`), keys: String(at + 1), id: String(at + 1) }));

/** How long an empty parts search waits after the pointer leaves the card, in ms. */
const LEAVE_MS = 400;

/** The way to the parts tree from beside it: lists every part that is hidden now. */
type TreeHandle = { showHidden: () => void };

/**
 * The parts tree in its panel, or in a drawer on a phone. Floating, its card folds down to its title,
 * and the browser remembers it. Its foot says what is hidden, also while folded (`HiddenFoot`). A right-click on a row, or its "...",
 * opens the row's menu: `menuOf` a part or sub-assembly, or for a row of copies, open and hide.
 */
function TreePlace({
  nodes,
  revision,
  phone,
  drawerOpen,
  onDrawer,
  away,
  look,
  change,
  selection,
  onSelect,
  onSelectAll,
  allMenu,
  hintsRest,
  chosenWords,
  onlyWords,
  onShow,
  hiding,
  hideIn,
  hideRows,
  handle,
  fasteners,
  canEdit,
  menuOf,
  copiesRow,
  kindOf,
}: {
  nodes: TreeFile["nodes"];
  revision: string;
  phone: boolean;
  /** Whether the drawer is open, on a phone. */
  drawerOpen: boolean;
  onDrawer: (open: boolean) => void;
  /** True while the parts step aside, such as during a tour: then ⌘F is the browser's own search again. */
  away: boolean;
  look: TreeLook;
  change: (next: Partial<TreeLook>) => void;
  selection: Selection;
  onSelect: (path: string) => void;
  /** Selects several rows. Undefined while a click on a row adds it to a new motion. */
  onSelectAll?: (next: Selection) => void;
  /** The menu of all selected parts, while several are. */
  allMenu?: MenuEntry[];
  /** Whether the key of Show only ends it now. */
  hintsRest: boolean;
  /** What stands for all selected parts: a name, or how many. */
  chosenWords: string;
  /** The same for the parts that show alone. */
  onlyWords: string;
  /** Brings the parts to the front of the side they are docked on, and unfolds that side. */
  onShow: () => void;
  hiding: ShownHiding;
  /** Where the film hides a part, in place of the count in the title. False shows the count. */
  hideIn: ReactNode;
  /** The rows of a menu that hide parts: `own` does it for you alone. */
  hideRows: (paths: readonly string[], own: MenuEntry) => MenuEntry[];
  handle: Ref<TreeHandle>;
  fasteners: Fasteners;
  canEdit: boolean;
  menuOf: (path: string, more?: MenuEntry[]) => MenuEntry[];
  /** The line that selects every copy of the parts at `paths`, if there are more. */
  copiesRow: (paths: readonly string[]) => MenuEntry[];
  /** What moves the part at a path, for the small sign on its row. */
  kindOf: ReturnType<typeof moverKinds>;
}) {
  const { side } = usePanel();
  const parts = useMemo(() => numberText(partCount(nodes)), [nodes]);
  /** Only a floating card folds down to its title. A docked one folds with its side. */
  const shut = look.shut && side === null;
  const title = (
    <>
      <h2 className={CARD_TITLE}>{t("model.panels.parts")}</h2>
      {hideIn || <Tag className="card-fresh">{parts}</Tag>}
    </>
  );
  const state = usePartsTree(nodes, selection.lead, hiding, fasteners.paths);
  const { find } = state;
  const openFind = (shown: boolean) => {
    if (shown && shut) change({ shut: false });
    // Docked, the parts may be folded away or stand behind another panel.
    if (shown && side) onShow();
    find.show(shown);
  };
  useImperativeHandle(handle, () => ({
    showHidden() {
      openFind(true);
      find.setFilter("hidden");
    },
  }));
  const tools = (
    <>
      <Tool label={t("model.tree.collapse")} side="bottom" render={<Button variant="quiet" size="icon-sm" disabled={!state.canCollapse} onClick={state.collapse} />}>
        <ChevronsDownUp />
      </Tool>
      <Tool label={t("model.tree.search")} shortcut="findPart" side="bottom" render={<Button variant="quiet" size="icon-sm" aria-pressed={find.shown} onClick={() => openFind(!find.shown)} />}>
        <Search />
      </Tool>
    </>
  );
  // An empty search shuts a moment after the pointer leaves the card, unless a menu is
  // open. Once it holds words or a filter it stays, so you can look at what it found in 3D.
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stay = () => clearTimeout(leaving.current);
  const leave = () => {
    stay();
    if (!find.shown || find.words || find.filter !== "all") return;
    leaving.current = setTimeout(() => {
      if (!menuOpen()) find.show(false);
    }, LEAVE_MS);
  };
  useEffect(() => stay, []);
  // ⌘F or Ctrl+F searches the parts from anywhere on the stage, in place of the browser's own search,
  // and takes the cursor back to an open search. Not while the card is away.
  useShortcut("findPart", () => openFind(true), !away);
  const [menu, setMenu] = useState<{ row: TreeRow; at: MenuAnchor } | null>(null);
  /** Whether a row's menu is that of all selected parts: the row is among them. */
  const forAll = (row: TreeRow) => allMenu !== undefined && holdsRow(selection.paths, row);
  const rowMenu = (row: TreeRow): MenuEntry[] => {
    if (allMenu && forAll(row)) return allMenu;
    const openAll: MenuEntry[] = row.canOpen ? [{ label: t("model.tree.openInside"), icon: ListTree, keys: "alt+click", onClick: () => state.toggle({ ...row, open: false }, true) }] : [];
    if (row.path !== null) return menuOf(row.path, row.kind === "assembly" ? openAll : []);
    // A row of copies, or of fasteners, stands for no one part: it only opens, and hides them all at once.
    const hidden = row.paths.every(hiding.isHidden);
    const hideAll = row.fasteners ? (hidden ? "model.tree.showFasteners" : "model.tree.hideFasteners") : hidden ? "model.tree.showCopies" : "model.tree.hideCopies";
    const own = { label: t(hideAll, { count: row.copies }), icon: hidden ? Eye : EyeOff, onClick: () => hiding.toggle?.(row.paths) };
    // The fasteners hide as a group, in the film too, with their own button.
    const hideAllRows = row.fasteners ? (hiding.toggle ? [own] : []) : hideRows(row.paths, own);
    // Those under this row may not be all: other sub-assemblies can have the same part.
    return [{ label: t(row.open ? "model.tree.close" : "model.tree.open"), icon: row.open ? ChevronUp : ChevronDown, onClick: () => state.toggle(row) }, ...openAll, ...(row.fasteners ? [] : [copyNumber(row.label)]), "line", ...hideAllRows, ...(row.fasteners ? [] : copiesRow(row.paths.slice(0, 1)))];
  };
  const tree = <PartsTree tree={state} label={t("model.tree.of", { revision })} selected={selection.paths} lead={selection.lead} onSelect={onSelect} onSelectAll={onSelectAll} isHidden={hiding.isHidden} onHide={hiding.toggle} onMenu={(row, at) => setMenu({ row, at })} menuFor={menu?.row.key ?? null} showingOnly={hiding.only !== null} kindOf={kindOf} />;
  const foot = <HiddenFoot hiding={hiding} fasteners={fasteners} canEdit={canEdit} hintsRest={hintsRest} onlyWords={onlyWords} onSelect={onSelect} />;
  const rowMenuShown = <PartMenu anchor={menu?.at ?? null} title={menu && forAll(menu.row) ? chosenWords : undefined} entries={menu ? rowMenu(menu.row) : []} onClose={() => setMenu(null)} />;

  if (!phone) {
    return (
      <div onPointerEnter={stay} onPointerLeave={leave} className="flex min-h-0 flex-1 flex-col">
        <PanelHead fold={t("model.tree.fold")} className="@container/parts">
          {title}
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            {tools}
            {side === null && (
              <Button variant="quiet" size="icon-sm" aria-label={t(shut ? "model.tree.unfold" : "model.tree.fold")} aria-expanded={!shut} onClick={() => change({ shut: !shut })}>
                <ChevronDown className={cn("transition-transform", GLIDE, shut && "-rotate-90")} />
              </Button>
            )}
          </div>
        </PanelHead>
        {/* One grid row that goes from all the room to none, so the card folds smoothly at any height. Folded, the rows are gone for readers too, once the fold ends. Open, they are there at once, so the search can take focus. */}
        <div inert={shut} className={cn("grid min-h-0 flex-auto transition-[grid-template-rows]", GLIDE, shut ? "grid-rows-[0fr]" : "grid-rows-[1fr]")}>
          <div className={cn("flex min-h-0 flex-col overflow-hidden", shut && "invisible transition-[visibility] duration-300")}>
            {tree}
          </div>
        </div>
        {foot}
        {rowMenuShown}
      </div>
    );
  }
  return (
    <StageDrawer
      label={t("model.tree.name")}
      close={t("model.panels.closeTree")}
      trigger={<><span>{t("model.panels.parts")}</span><Tag>{parts}</Tag></>}
      open={drawerOpen}
      onOpenChange={onDrawer}
      title={
        <>
          {title}
          <div className="ml-auto flex shrink-0 items-center">{tools}</div>
        </>
      }
    >
      {tree}
      {foot}
      {rowMenuShown}
    </StageDrawer>
  );
}

/**
 * The rows of the loading parts card, shaped like a real tree: the machine, then its parts one level
 * in. Each is [depth, opens, name length, amount length]. Fourteen rows, about as many as a tree shows at first.
 */
const SKELETON_ROWS: readonly (readonly [depth: number, opens: boolean, length: number, amount: number])[] = [
  [0, true, 132, 0],
  [1, true, 88, 20],
  [1, true, 104, 14],
  [1, true, 98, 14],
  [1, true, 112, 20],
  [1, true, 92, 10],
  [1, true, 108, 20],
  [1, true, 72, 14],
  [1, false, 96, 0],
  [1, false, 120, 0],
  [1, true, 84, 14],
  [1, true, 116, 20],
  [1, false, 100, 0],
  [1, true, 58, 20],
];

/**
 * The parts card while the parts tree is read: the shape of a real tree, with arrows, names, amounts
 * and the guide line, where the tree will be, so the page doesn't jump when
 * the tree comes. A light sweeps down it on a slant: each row starts a little later.
 */
function TreeSkeleton() {
  // Each row starts its sweep 12 px later than the one above, so the light leans like its band.
  const lag = (row: number) => row * 12;
  return (
    <div aria-busy className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <PanelHead>
        <h2 className={CARD_TITLE}>{t("model.panels.parts")}</h2>
        <Skel at={72} corner="md" className="h-4 w-8" />
        <span className="flex-1" />
      </PanelHead>
      <div aria-hidden className="relative flex flex-col px-1 pb-2">
        <span className="absolute top-6 bottom-2 left-[15px] w-px bg-(--edge)" />
        {SKELETON_ROWS.map(([depth, opens, length, amount], row) => {
          const arrow = 5 + depth * 11;
          return (
            <div key={row} className="relative flex h-6 items-center gap-1.5 pr-2 pointer-coarse:h-8" style={{ paddingLeft: arrow }}>
              {opens ? <Skel at={arrow + 4 + lag(row)} className="size-2.5" /> : <span className="size-2.5 shrink-0" />}
              <Skel at={arrow + 20 + lag(row)} className="h-2" style={{ width: length }} />
              {amount > 0 && <Skel at={240 + lag(row)} className="ml-auto h-2" style={{ width: amount }} />}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The menu line that copies a part's name without its copy number, which in most files is its part number. */
const copyNumber = (name: string): MenuEntry => ({
  label: t("model.menu.copyNumber"),
  icon: Copy,
  onClick: () => {
    const number = designName(name);
    navigator.clipboard.writeText(number).then(
      () => toast.success(t("model.menu.copiedNumber", { number })),
      () => toast.error(t("model.menu.notCopied")),
    );
  },
});

/**
 * Things that step aside, such as during a tour: they fade out, and come back as they
 * were. Only see-through-ness changes, so the 3D view never stutters, and the cards keep their place.
 */
function Away({ away, children }: { away: boolean; children: ReactNode }) {
  return (
    <div inert={away} className={cn("transition-[opacity,visibility]", GLIDE, away && "invisible opacity-0")}>
      {children}
    </div>
  );
}

/** The motion as Kinora's waiting change would make it, or null when it doesn't fit the motion as it is now. */
function previewOf(motion: MotionFile, { steps, groups }: PendingChange): MotionFile | null {
  try {
    const made = MotionFile.safeParse(applyChanges(motion, changesOf(motion, steps, groups)));
    return made.success ? made.data : null;
  } catch {
    return null;
  }
}
