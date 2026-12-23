"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { applyChanges, type ArrowChoices, type Background, type ChosenRef, type DrawnBox, changesOf, type JobKind, KINORA_COMMANDS, type Light, type Materials, ModelFile, moverOf, type ModuleJob, type ModuleSummary, MotionFile, type OpenedWorkspace, type ProposalListed, type Quality, type SavedViews, type Tour, TreeFile, type Version } from "@kinemate/schema";
import { backdropOf, type Cost, type Drawn, type FoundMaterials, ModelPreview, type MoveArrow, type PreviewHandle, type PreviewState, ViewCube } from "@kinemate/viewer";
import { cn } from "cn";
import { toast } from "sonner";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { Box, ChevronDown, ChevronsDownUp, Clapperboard, FileBox, ListTree, LoaderCircle, type LucideIcon, MonitorX, ScissorsLineDashed, Search, TriangleAlert } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { type CSSProperties, type ReactNode, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { LOOK_WIDTH, LookPanel, LookTitle, useLookWidth } from "@/components/look/look-panel";
import { Skel } from "@/components/skel";
import { ChatButton } from "@/components/motion/chat-button";
import type { KinoraAct, PendingChange } from "@/components/motion/kinora-act";
import { type ChatHandle, MOTION_WIDTH, MotionPanel, useMotionWidth } from "@/components/motion/motion-panel";
import { ViewsProvider } from "@/components/motion/suggested-views";
import { pathsOf } from "@/components/motion/refs";
import { TimelineDock } from "@/components/motion/timeline/dock";
import { MakeMoveCard, useMakeMove } from "@/components/motion/make-move-card";
import { useMotion } from "@/components/motion/use-motion";
import { useStageMarks } from "@/hooks/use-stage-marks";
import type { WidthRange } from "@/hooks/use-kept-width";
import { partCopies } from "@/components/look/part-copies";
import { useChoice } from "@/components/look/use-choice";
import { useFold } from "@/components/app-shell/app-shell";
import { BuilderChip } from "@/components/builder-chip";
import { useBuilder } from "@/components/builder-state";
import { RefreshCWIcon } from "@/components/icons/refresh-cw";
import { XIcon } from "@/components/icons/x";
import { Tag } from "@/components/tag";
import { useShortcut } from "@/lib/shortcuts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogOverlay, DialogPortal, DialogTrigger } from "@/components/ui/dialog";
import { useDark } from "@/hooks/use-dark";
import { useKept } from "@/hooks/use-kept";
import { usePhone } from "@/hooks/use-phone";
import { useResizeEdge } from "@/hooks/use-resize-edge";
import { api } from "@/lib/api";
import { GLIDE } from "@/lib/glide";
import { lookHref, modelHref, moduleApi, moduleHref, modulePageHref, viewingOf } from "@/lib/hrefs";
import { ProcessingCard, STEP_WORDS } from "@/components/workspace/processing-card";
import { ShareButton } from "@/components/share/share-button";
import { useVersions } from "@/components/workspace/saved-versions";
import { isLive, revisionJob, useModuleJobs } from "@/components/workspace/use-module-jobs";
import { type Fasteners, useFasteners } from "./fasteners";
import { HiddenFoot } from "./hidden-foot";
import { type MenuAnchor, type MenuEntry, PartMenu } from "./part-menu";
import { designName, type TreeRow } from "./tree-rows";
import { type HiddenParts, useHiddenParts } from "./use-hidden-parts";
import { PartsTree, partCount, usePartsTree } from "./parts-tree";
import { SelectedPart } from "./selected-part";
import { OtherFileNote, ViewingBanner } from "./viewing-banner";
import { ABOVE_DOCK, CARD_TITLE, CARD_TITLE_ROW, STAGE_NOTE, STAGE_TOP } from "./stage-card";
import { StageNav } from "./stage-nav";
import type { StepFile } from "./version-switch";
import { DisplayMenu } from "./display-menu";
import { ViewsCard } from "./views-card";
import { PickHint, useFacePick } from "./face-pick";
import { PlacementCard, type SavedPlacement, usePlacement } from "./placement-card";
import { SectionCard, useSection } from "./section";
import { useSavedChoices } from "@/components/saved-choices";
import { Readouts } from "./readouts";
import { menuOpen, StageTools, Tool, typing, UndoRedo, useUndoKeys, VIEW_KEYS } from "./stage-tools";
import { useHistory } from "./use-history";
import { TREE_WIDTH, type TreeLook, useTreeLook } from "./tree-look";
import { CameraStage } from "@/components/tour/camera-stage";
import { Showcase } from "@/components/tour/showcase";
import { TourProvider } from "@/components/tour/suggested-tour";
import { useCameraLine } from "@/components/tour/use-camera-line";
import { TOUR_PLAY, type Showcase as ShowcaseState, useShowcase } from "@/components/tour/use-showcase";

/** A tree not read yet. */
const NO_NODES: TreeFile["nodes"] = [];
const NO_SIZES: ReadonlyMap<string, number> = new Map();
/** No parts marked. */
const NO_PATHS: readonly string[] = [];
/** No saved views: a list, so the first save keeps the shape the file has. */
const NO_VIEWS: SavedViews = [];
/** What the button that plays the showcase tour says, and what it asks Kinora for one with. */
const TOUR_LABEL = "Play the tour";
const TOUR_WORDS = KINORA_COMMANDS.find(({ name }) => name === "tour")!.text;
/** No arrow choices: every belt and group follows the rule. */
const NO_ARROWS: ArrowChoices = {};

/** How far the floating cards sit from the stage's edge, in pixels: `left-3` and `top-3`. */
const EDGE = 12;
/** What a 36 px chip at the edge of the stage takes with the gaps round it, and so does the bar along the top. */
const CHIP_ROOM = 60;
/** What Kinora's card with a change of the tour takes over the dock's bar. */
const ASK_ROOM = 188;
/** On a narrow stage the dock's bar steps left of a shot's card: half of the bar, the card and the gaps beside it. The bar is wider while you write in it. */
const BESIDE_CARD = { bar: "translate-x-[min(0px,calc(50cqw-550px))]", writing: "translate-x-[min(0px,calc(50cqw-620px))]" };
/** How wide the card of a chosen step or shot is, and what a note under the top bar takes. */
const [CARD_WIDTH, BANNER_ROOM] = [320, 44];

/**
 * The Model, Look and Motion pages: one 3D stage for all three, so going from one to another never
 * loads the model again. `view` says which: "model" has the parts tree on the left, "look" has the
 * light and quality settings on the right, and "motion" the chat that finds what moves.
 *
 * The 3D stage fills the whole shell, and the controls float on it. A bar floats
 * along the top, and the parts tree floats under it on the left, or opens as a drawer on a phone.
 * The model is framed in the free part beside the open tree. The side panel and menus lie over the
 * stage and never move it. The processing card floats at the bottom while a job runs. The 3D
 * preview fills the stage once processing has made its file. `revision` is the one on the stage,
 * or null before the first import.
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
  materials: savedMaterials,
  views: savedViews,
  arrows: savedArrows,
  tour: savedTour,
  part,
  view: page,
  version,
}: {
  workspace: Pick<OpenedWorkspace, "id" | "name">;
  module: Pick<ModuleSummary, "id" | "name" | "revision">;
  revision: string | null;
  /** The module's STEP files, newest first, for the switch beside its name. */
  revisions: StepFile[];
  /** How the builder placed the machine, and the up axis guessed from the STEP file's design program. */
  placement: SavedPlacement;
  /** The light the builder chose, if any. */
  light?: Light;
  /** The quality the builder chose, if any. */
  quality?: Quality;
  /** The background the builder chose, if any. */
  background?: Background;
  /** The materials the builder chose, if any. */
  materials?: Materials;
  /** The views the builder saved, if any. */
  views?: SavedViews;
  /** Which belts and groups the builder chose to always or never show their motion arrow, if any. */
  arrows?: ArrowChoices;
  /** The showcase tour the builder made, if any. */
  tour?: Tour;
  /** The path of the part the address names: it opens selected. */
  part?: string;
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
  const viewingWhy = version ? "A saved version never changes." : otherFile ? "Go back to Current to change it." : undefined;
  const canEdit = builder.canEdit && !viewingWhy;
  const [tree, setTree] = useRevisionFile<TreeFile>(revision);
  const [model, setModel] = useRevisionFile<ModelFile>(revision);
  const [preview, setPreview] = useState<PreviewState>("loading");
  const dark = useDark();
  const phone = usePhone();
  // The parts card and the part's menu show on Model, Motion and Look.
  const treeHere = page === "model" || page === "motion" || page === "look";
  const [look, changeLook] = useTreeLook(page === "model" ? undefined : page);
  const lookApi = moduleApi(workspaceId, moduleId, "look");
  const placement = usePlacement(moduleApi(workspaceId, moduleId, "placement"), savedPlacement, canEdit);
  /** Kinora's change that waits for your Accept: the timeline and the 3D view play it as a preview meanwhile. */
  const [pending, setPending] = useState<PendingChange | null>(null);
  /** What it does to the tour's shots, if it is one to the tour: until you answer, nothing else changes them. */
  const tourWaits = pending && pending.shots.length > 0 ? pending.shots : null;
  const history = useHistory(canEdit, tourWaits ? "tour" : undefined);
  /** The module's versions, for the switch beside its name, which says whether one keeps the module just as it is now. */
  const [versions, readVersions] = useVersions(workspaceId, moduleId);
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
  const materials = useChoice<Materials>(lookApi, "materials", savedMaterials, canEdit, history);
  const views = useChoice<SavedViews>(lookApi, "views", savedViews ?? NO_VIEWS, canEdit, history);
  const arrowChoices = useChoice<ArrowChoices>(lookApi, "arrows", savedArrows ?? NO_ARROWS, canEdit, history);
  /** The CAD colours of the machine and of the selected part, as the 3D view found them. */
  const [found, setFound] = useState<FoundMaterials>();
  /** Whether the round handles on the factory floor show: while the factory's settings do. */
  const [factoryHandles, setFactoryHandles] = useState(false);
  const lookChoices = [light, quality, background, materials];
  const lookStates = lookChoices.map((choice) => choice.state);
  /** Saving while any is on its way, and only tried while any differs from the file. */
  const lookState = lookStates.includes("saving") ? "saving" : lookStates.includes("trying") ? "trying" : "saved";
  const backdrop = backdropOf(background.chosen, dark);
  /** How the 3D view draws the picture now. */
  const [drawn, setDrawn] = useState<Drawn>();
  useStageMarks({ drawn, dark, backdropDark: backdrop.dark });
  const { selected, select } = useSelection(part);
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
  useHideKeys(selected, hiding);
  const nodeOf = useMemo(() => new Map((tree?.nodes ?? NO_NODES).map((node) => [node.path, node])), [tree]);
  const nameOf = (path: string) => nodeOf.get(path)?.name ?? path;
  /** What a right-click on the 3D view opened a menu for, a part or the empty stage (null), and where. */
  const [stageMenu, setStageMenu] = useState<{ path: string | null; at: MenuAnchor } | null>(null);
  const [lookWidth, setLookWidth] = useLookWidth();
  const [motionWidth, setMotionWidth] = useMotionWidth();
  /**
   * The chat with Kinora, on every page with the 3D view. On a desk its bar waits on the dock at the
   * bottom of the stage, and the card opens once you send or click the dock. On a phone the chat is
   * a drawer that the Chat button opens.
   */
  const [chatWanted, setChatOpen] = useState(false);
  /** The chat is about the module as it is now: it is never open while the stage shows something else. */
  const chatOpen = chatWanted && !viewingWhy;
  const chat = useRef<ChatHandle>(null);
  /** The newest proposal, whose draft cycle plays on the Motion page until you accept it. */
  const [newest, setNewest] = useState<ProposalListed>();
  const motionFile = useMotion(workspaceId, moduleId, version ? undefined : newest, canEdit, history, you, version?.id);
  /** A move you make by hand, from a part's menu on the Motion page: never while Kinora's draft shows, which you accept first. */
  const makeMove = useMakeMove({ view, motion: motionFile.saved ?? null, change: motionFile.change, up: placement.placed.up, nameOf });
  const canMake = page === "motion" && canEdit && motionFile.saved !== undefined && !motionFile.draft;
  const section = useSection();
  const facePick = useFacePick(
    (picked) => ("cut" in picked ? section.picked(picked.cut) : "face" in picked ? makeMove.picked(picked.face) : void placement.change(picked)),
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
  const ghost = useMemo(() => (pending && !tourWaits && motionFile.motion && !motionFile.draft ? previewOf(motionFile.motion, pending) : null), [pending, tourWaits, motionFile.motion, motionFile.draft]);
  /** What Kinora did on the timeline since this page opened, in order, for its cursor to act out. */
  const [acts, setActs] = useState<readonly KinoraAct[]>([]);
  const took = useRef(motionFile.took);
  useEffect(() => {
    took.current = motionFile.took;
  });
  /** Makes a change of Kinora's to the tour on the shots here. */
  const tookShots = useRef<ShowcaseState["took"]>(undefined);
  const onAct = useCallback((act: KinoraAct) => {
    if (act.kind === "motion") void took.current(act);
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
    const hidden = hiding.isHidden(path);
    const only = hiding.only === path;
    const facts = canEdit && nodeOf.get(path)?.kind === "part" ? fasteners.factsOf(path) : undefined;
    const mover = page === "motion" ? beltOrGroupOf(path) : undefined;
    // The chat is there once the 3D view shows.
    const chatting = canEdit && shown;
    // Without a step there is no cycle yet, and no line for a shot to stand on.
    const films = page === "motion" && canEdit && shown && !viewingWhy && !phone && motionFile.motion?.steps.length ? motionFile.motion : null;
    const onPage: MenuEntry[] = [
      ...(page === "model" ? [{ label: "Open material in Look", href: lookHref(workspaceId, moduleId, asked) }] : []),
      ...(page === "look" ? [{ label: "Change its material", onClick: () => select(path) }] : []),
      ...(facts && page === "model" ? [{ label: facts.fastener ? "Not a fastener" : "Mark as fastener", onClick: () => void fasteners.mark(path, !facts.fastener) }] : []),
      ...(mover ? [{ label: `Show ${mover.name}`, onClick: () => setStepMarked(mover.parts) }] : []),
      ...(!mover && canMake && !makeMove.draft ? [{ label: "Make this move", onClick: () => startMove(path) }] : []),
      ...(films && !cameraLine.waiting && films.groups.some(({ id }) => id === mover?.id) ? [{ label: "Follow in a new shot", onClick: () => filmPart(path, true) }] : []),
      ...(films && !cameraLine.waiting ? [{ label: "Show in a new shot", onClick: () => filmPart(path, false) }] : []),
    ];
    return [
      { label: "Fit to screen", shortcut: "fit" as const, disabled: hidden, onClick: () => view.current?.fitPart(path) },
      { label: only ? "Show the rest" : "Show only", shortcut: "showOnly" as const, onClick: () => hiding.showOnly(only ? null : path) },
      { label: hidden ? "Show" : "Hide", shortcut: "hide" as const, onClick: () => hiding.toggle([path]) },
      ...more,
      ...(onPage.length > 0 ? ["line" as const, ...onPage] : []),
      "line",
      ...(chatting ? [{ label: "Add to chat", shortcut: "addToChat" as const, onClick: () => addToChat(path) }] : []),
      ...(chatting && mover ? [{ label: `Add ${mover.name} to chat`, onClick: () => addMoverToChat(mover) }] : []),
      copyNumber(nameOf(path)),
    ];
  };
  /** Opens the card that makes a move of the part at `path`, in place of the chosen step's card. */
  const startMove = (path: string) => {
    select(null);
    setStepArrow(null);
    setClears((count) => count + 1);
    makeMove.start(path);
  };
  /** The belt or moving group a part belongs to on the timeline, if any. */
  const beltOrGroupOf = (path: string) => {
    const found = motionFile.motion;
    return found ? moverOf([...found.belts, ...found.groups], path) : undefined;
  };
  /** Points Kinora at a belt or moving group. */
  const addMoverToChat = (mover: { id: string; name: string }) => chat.current?.ask([{ mover: mover.id, words: mover.name }]);
  /** Points Kinora at one part: the chip keeps the whole path, with the copy's number, so Kinora knows which copy you mean. */
  const addToChat = (path: string) => chat.current?.ask([{ path, words: nameOf(path) }]);
  useAddKey(canEdit ? selected : null, addToChat);
  /** The numbered things the chat points at, and the number under the pointer there: each gets a pin in 3D. */
  const [chatRefs, setChatRefs] = useState<{ refs: readonly ChosenRef[]; lit: number | null }>(NOT_POINTED);
  const onRefs = useCallback((refs: readonly ChosenRef[], lit: number | null) => setChatRefs(refs.length === 0 ? NOT_POINTED : { refs, lit }), []);
  const pins = useMemo(() => chatRefs.refs.map((ref) => ({ n: ref.n, paths: pathsOf(ref, motionFile.motion), lit: ref.n === chatRefs.lit })), [chatRefs, motionFile.motion]);
  /** The chosen step's move, as an arrow on its group in 3D. */
  const [stepArrow, setStepArrow] = useState<MoveArrow | null>(null);
  /** The motion as you drag a bar on the timeline, or as Kinora's cursor acts it out: the 3D view plays it meanwhile. */
  const [trying, setTrying] = useState<MotionFile | null>(null);
  /** How tall the timeline stands at the bottom of the stage, in pixels: 0 while it doesn't show. */
  const [dockHeight, setDockHeight] = useState(0);
  const dockRoom = dockHeight ? dockHeight + EDGE : 0;
  const [phoneChat, setPhoneChat] = useState(false);
  /** Whether you use the bar on the dock now. */
  const [engaged, setEngaged] = useState(false);
  // Going to another page shuts the chat, so the page shows its own cards.
  const [pageWas, setPageWas] = useState(page);
  if (pageWas !== page) {
    setPageWas(page);
    setChatOpen(false);
    makeMove.cancel();
  }
  /**
   * While you ask Kinora or read the chat, the cards step aside, so the chat and the machine have the
   * stage. They come back as they were. Kinora's changes show on the machine itself.
   */
  const quiet = !phone && !viewingWhy && (chatOpen || engaged);
  /** How much of the stage's right side the cards cover: the chat card, or the look settings. */
  const besideRight = phone ? 0 : chatOpen ? EDGE + motionWidth : page === "look" ? EDGE + lookWidth : 0;
  /** How much of the stage's left side the parts card covers. */
  const besideLeft = treeHere && tree && !phone && !look.shut && !chatOpen ? EDGE + look.width : 0;
  /** The dock at the bottom of the stage, where the chat's bar waits while the card is shut. */
  const [dock, setDock] = useState<HTMLElement | null>(null);
  /** Parts the chat marks, such as one moving group or what Claude looks at. */
  const [marked, setMarked] = useState<readonly string[]>(NO_PATHS);
  /** The parts of the material under the pointer in the Look panel. */
  const [pointed, setPointed] = useState<readonly string[]>(NO_PATHS);
  /** Counts the clicks beside the machine: each one clears everything chosen or marked, in the chat and on the timeline too. */
  const [clears, setClears] = useState(0);
  /** A click on the model chooses its part. Beside the machine it clears everything: no part, no marked group, no chosen step, nothing see-through. */
  const pick = (path: string | null) => {
    // While you make a move, a click on a part adds it to the move or takes it away.
    if (makeMove.draft) return void (path && makeMove.toggle(path));
    select(path);
    if (path !== null) return;
    setMarked(NO_PATHS);
    setStepMarked(NO_PATHS);
    setStepArrow(null);
    view.current?.seeThrough(null);
    setClears((count) => count + 1);
  };
  /** The card of the move you make, on the stage's right, or under the bar on a phone. Away while you pick a face for it, so the hint shows. */
  const moveCard = makeMove.draft && !facePick.picking && (
    <MakeMoveCard
      key="new-move"
      draft={makeMove.draft}
      measured={makeMove.box !== null}
      nameOf={nameOf}
      onChange={makeMove.change}
      onKind={makeMove.kind}
      onPick={() => facePick.start("move")}
      onRemove={makeMove.toggle}
      onMake={makeMove.make}
      onCancel={makeMove.cancel}
    />
  );
  /** The Display card's switches, saved on this computer. */
  const { choices, choose } = useSavedChoices();
  const { counters, floorGrid: grid, motionArrows, arrowSize, motionLabels } = choices;
  const counting = Object.values(counters).some(Boolean);
  /** What the picture costs, null until the first count comes. Only counted while a counter shows. */
  const [cost, setCost] = useState<Cost | null>(null);
  /** Whether you may turn the camera below the floor, on this browser. Off until you turn it on. */
  const [belowKept, keepBelow] = useKept("km-below-floor");
  const belowFloor = belowKept === "on";
  /** The menu of the empty stage: the camera only, nothing that touches a part. */
  const cameraMenu = useMemo(
    (): MenuEntry[] => [
      { label: "Fit to screen", shortcut: "fit" as const, onClick: () => view.current?.fitView() },
      { label: "Reset view", shortcut: "resetView" as const, onClick: () => view.current?.resetView() },
      { label: "Look from", sub: LOOK_FROM, onSub: (key) => view.current?.viewFrom(VIEW_KEYS[key]) },
      "line",
      { label: "Turn below the floor", on: belowFloor, onClick: () => keepBelow(belowFloor ? "off" : "on") },
    ],
    [belowFloor, keepBelow],
  );
  const showGrid = (on: boolean) => choose({ floorGrid: on });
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
  const copies = useMemo(() => partCopies(tree?.nodes ?? NO_NODES), [tree]);
  // The model shows once the fasteners are known too, so they never vanish after it appears.
  const shown = model && preview === "ready" && fasteners.ready;
  const stageBox = useRef<HTMLDivElement>(null);
  const showcase = useShowcase({ view, motion: page === "motion" ? motionFile.motion : null, placement: placement.placed, name: module.name, saved: savedTour, lookApi, canEdit, history, ready: Boolean(shown), boxes });
  useEffect(() => {
    tookShots.current = showcase.took;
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
    waiting: tourWaits,
    leads: canEdit,
    look: useMemo(() => JSON.stringify([light.chosen, background.chosen, materials.chosen, quality.chosen, placement.placed, hiding.smaller, hiding.hidden]), [light.chosen, background.chosen, materials.chosen, quality.chosen, placement.placed, hiding.smaller, hiding.hidden]),
  });

  /** Adds a shot of a part, and lets go of the part: the film shows it as it is, not marked. */
  const filmPart = (path: string, follows: boolean) => {
    if (cameraLine.filmThing({ id: path, name: nameOf(path) }, follows)) select(null);
  };

  /** Camera view: the film's picture has the stage, and what would stand over it steps aside. */
  const filming = cameraLine.mode === "camera" && !touring;
  /** In Camera view the parts card is only a chip, until you open it. */
  const [partsOut, setPartsOut] = useState(false);
  if (partsOut && !filming) setPartsOut(false);
  /** The place under the parts card for the small picture of what the tour's camera sees. */
  const [picturePlace, setPicturePlace] = useState<HTMLElement | null>(null);
  const panelRoom = useFold();
  /** How much of each side of a stage this wide lies under cards, with the gap to the film's picture in Camera view. */
  const filmArea = (width: number) => ({
    left: (panelRoom.folded ? 0 : panelRoom.width) + (chatOpen ? EDGE : (filming ? partsOut : besideLeft > 0) ? EDGE + look.width + EDGE : CHIP_ROOM),
    right: (chatOpen ? EDGE + motionWidth : 0) + (cameraLine.carded ? EDGE + CARD_WIDTH + EDGE : chatOpen ? EDGE : CHIP_ROOM),
    top: CHIP_ROOM + (version || otherFile ? BANNER_ROOM : 0),
    // The chat's bar stands over the tools bar where the stage is narrow.
    bottom: dockRoom + (width <= 1200 && !chatOpen ? 106 : 62),
  });

  return (
    <div ref={stageBox} style={{ ...backdrop.style, "--dock": `${dockRoom}px` } as CSSProperties} className="stage-floor @container/stage absolute inset-0 overflow-clip max-md:top-band">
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
            label={`3D preview of ${revision}: drag to turn, right-drag to move, scroll or pinch to zoom`}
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
            materials={materials.chosen}
            onMaterials={setFound}
            onDrawn={setDrawn}
            covered={touring ? 0 : besideLeft}
            coveredRight={touring ? 0 : besideRight}
            coveredBottom={touring ? 0 : dockRoom}
            grid={grid}
            arrows={motionArrows ? arrowSize : null}
            arrowChoices={arrowChoices.chosen}
            labels={motionLabels && !touring && !filming}
            belowFloor={belowFloor}
            selected={touring ? null : selected}
            marked={touring ? NO_PATHS : makeMove.draft?.parts ?? (pointed.length > 0 ? pointed : phone ? (phoneChat ? marked : stepMarked) : chatOpen ? marked : stepMarked)}
            hidden={hiding.hidden}
            motion={page === "motion" ? (makeMove.preview?.motion ?? trying ?? ghost ?? motionFile.motion) : null}
            motionOf={`${moduleId}/${revision}`}
            arrow={page === "motion" && !chatOpen && !touring ? (makeMove.preview?.arrow ?? stepArrow) : null}
            pins={touring ? NO_PINS : pins}
            onMiddles={measuredGroups}
            onSizes={measured}
            onPick={pick}
            onMenu={treeHere ? (path, at) => {
              if (path !== null) select(path);
              setStageMenu({ path, at });
            } : undefined}
            onSquare={setSquare}
            onState={setPreview}
            onCost={counting ? setCost : undefined}
            className="size-full touch-none"
          />
        </motion.div>
      )}
      {page === "motion" && shown && !phone && !touring && cameraLine.shots.length > 0 && (
        <CameraStage view={view} camera={cameraLine} look={showcase.look} sky={showcase.sky} area={filmArea} canEdit={canEdit && !viewingWhy} asks={canEdit && cameraLine.waiting && !chatOpen ? ASK_ROOM : 0} writing={engaged && !chatOpen} picturePlace={quiet ? null : picturePlace} />
      )}
      {!shown && <Waiting tone={backdrop.style ? (backdrop.dark ? "dark" : "light") : undefined}>{waitingText({ revision, tree, model, preview, job, canEdit, busy, start, overview: moduleHref(workspaceId, moduleId), ofVersion: Boolean(version) })}</Waiting>}
      <Away away={touring}>
      {/* A saved version has nothing to undo, no chat and no version to save: those all act on the module as it is now. */}
      <StageNav workspace={workspace} module={module} shown={{ version, revision, on: module.revision, revisions, versions, onRead: readVersions }} current={page} edit={!phone && !viewingWhy && <UndoRedo history={history} />}>
        <div className="on-stage flex items-center gap-2">
          {phone && !viewingWhy && <ChatButton open={phoneChat} onToggle={() => setPhoneChat(!phoneChat)} />}
          {revision && !otherFile && <ShareButton workspaceId={workspaceId} moduleId={moduleId} name={module.name} versions={versions} onRead={readVersions} shown={version?.id ?? null} />}
          <BuilderChip size="default" saveVersion={!viewingWhy} />
        </div>
      </StageNav>
      </Away>
      {treeHere && tree && revision && (
        <Away away={quiet || touring}>
          <TreePlace nodes={tree.nodes} revision={revision} phone={phone} away={quiet || touring} look={look} change={changeLook} selected={selected} onSelect={makeMove.draft ? makeMove.toggle : select} hiding={hiding} fasteners={fasteners} canEdit={canEdit} menuOf={menuOf} nameOf={nameOf} chip={filming ? { on: !partsOut, set: (on) => setPartsOut(!on) } : undefined} under={setPicturePlace} />
        </Away>
      )}
      {treeHere && !phone && revision && !tree && (tree === undefined || (job && isLive(job))) && <TreeSkeleton width={look.width} />}
      <PartMenu
        anchor={stageMenu?.at ?? null}
        title={stageMenu?.path ? [nameOf(stageMenu.path), page === "motion" && beltOrGroupOf(stageMenu.path)?.name].filter(Boolean).join(" · in ") : undefined}
        entries={stageMenu ? (stageMenu.path === null ? cameraMenu : menuOf(stageMenu.path)) : []}
        onClose={() => setStageMenu(null)}
      />
      {page === "model" && tree && revision && shown && selected !== null && (
        <Away away={quiet || touring}>
          <SelectedPart
            nodes={tree.nodes}
            path={selected}
            revision={revision}
            materialHref={lookHref(workspaceId, moduleId, asked)}
            hidden={hiding.isHidden(selected)}
            only={hiding.only === selected}
            fastener={fasteners.factsOf(selected)}
            onMark={canEdit ? (fastener) => fasteners.mark(selected, fastener) : undefined}
            onHide={() => hiding.toggle([selected])}
            onOnly={() => hiding.showOnly(hiding.only === selected ? null : selected)}
            onFit={() => view.current?.fitPart(selected)}
            onClear={() => select(null)}
          />
        </Away>
      )}
      {page === "look" && shown && (
        <Away away={quiet}>
          <SidePlace
            label="Look"
            resize="Resize the look settings"
            phone={phone}
            width={lookWidth}
            onWidth={setLookWidth}
            range={LOOK_WIDTH}
            drawerTitle={<LookTitle />}
          >
            {(titled) => (
              <LookPanel
                light={light.chosen}
                onLight={light.change}
                background={background.chosen}
                onBackground={background.change}
                materials={materials.chosen}
                onMaterials={materials.change}
                found={found}
                selected={selected}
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
            )}
          </SidePlace>
        </Away>
      )}
      {/* One place for the chat on every page, so it stays the same card when you go between them. */}
      {shown && !viewingWhy && (
        <Away away={touring}>
        <SidePlace
          label="Chat"
          resize="Resize the chat"
          phone={phone}
          width={motionWidth}
          onWidth={setMotionWidth}
          range={MOTION_WIDTH}
          open={phone || chatOpen}
          tall
          drawer={{ open: phoneChat, onOpenChange: setPhoneChat }}
          drawerTitle={<h2 className={CARD_TITLE}>Chat</h2>}
        >
          {(titled) => (
            <ViewsProvider value={{ views: views.chosen, view, ...(canEdit && { onChange: views.change }) }}>
              <TourProvider
                value={{
                  own: showcase.own,
                  line: showcase.shots,
                  sent: showcase.sent,
                  play: showcase.player.play,
                  ...(canEdit && !tourWaits && { use: showcase.changeShots }),
                }}
              >
              <MotionPanel
                workspaceId={workspaceId}
                moduleId={moduleId}
                view={view}
                onMark={setMarked}
                titled={titled}
                open={phone || chatOpen}
                onOpen={() => (phone ? setPhoneChat(true) : setChatOpen(true))}
                onClose={() => (phone ? setPhoneChat(false) : setChatOpen(false))}
                dock={phone ? null : dock}
                onEngage={setEngaged}
                onNewest={setNewest}
                handle={chat}
                names={voiceNames}
                clears={clears}
                motion={motionFile.motion}
                onAct={onAct}
                onPending={setPending}
                listed={tree?.nodes}
                onRefs={onRefs}
              />
              </TourProvider>
            </ViewsProvider>
          )}
        </SidePlace>
        </Away>
      )}
      {/* The dock: the chat's bar at the bottom middle. Lifted over the tools bar where the stage is narrow. */}
      {shown && !phone && (
        <div className={cn("pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-center gap-2 @max-[1200px]/stage:bottom-14", ABOVE_DOCK, GLIDE, cameraLine.carded && !chatOpen && BESIDE_CARD[engaged ? "writing" : "bar"], ((job && isLive(job)) || touring) && "invisible")}>
          <div ref={setDock} className="flex w-full justify-center" />
        </div>
      )}
      {/* The note of a saved version shows from the start, before the model is drawn, and also when there is none to draw. */}
      {(shown || version || otherFile) && !touring && (
        <div className={STAGE_TOP}>
          {version && <ViewingBanner version={version} now={modulePageHref(page, workspaceId, moduleId)} same={versions === undefined || versions.live === version.id} />}
          {otherFile && <OtherFileNote revision={otherFile} now={modulePageHref(page, workspaceId, moduleId)} />}
          {shown && facePick.picking && <PickHint picking={facePick.picking} onStop={facePick.stop} />}
          {shown && phone && <AnimatePresence>{moveCard}</AnimatePresence>}
          {shown && section.editing && !facePick.picking && (
            <SectionCard cut={section.cut} onChange={section.onCut} onPick={() => facePick.start("cut")} onRemove={section.remove} onCancel={section.cancel} onDone={section.done} />
          )}
          {shown && page === "look" && lookState === "trying" && !canEdit && !facePick.picking && (
            <div role="status" className={cn(STAGE_NOTE, "whitespace-nowrap")}>
              {`Trying a look. ${viewingWhy ?? "Only the builder can save it."}`}
              <Button
                variant="raised"
                size="sm"
                onClick={() => {
                  for (const choice of lookChoices) choice.reset();
                }}
              >
                Reset
              </Button>
            </div>
          )}
        </div>
      )}
      {shown && (
        <Away away={(!phone && engaged) || touring}>
          <StageTools
            lead={phone && !viewingWhy && <UndoRedo history={history} />}
            view={view}
            selected={selected}
            views={views.chosen}
            belowFloor={belowFloor}
            onBelowFloor={(on) => keepBelow(on ? "on" : "off")}
          >
            <Tool label="Section" render={<Button variant="quiet" size="icon-sm" aria-pressed={!filming && (section.editing || section.cut !== null)} onClick={() => {
              // The tour shows the machine whole, so a cut shows in Free view.
              if (!filming) return toggleSection();
              cameraLine.setMode("free");
              if (section.cut === null) toggleSection();
            }} />}>
              <ScissorsLineDashed size={16} />
            </Tool>
            <ViewsCard views={views.chosen} canEdit={canEdit} onChange={views.change} view={view} />
            {/* The tour plays the motion, so it plays on Motion. Shots are only made there: here the motion alone says there is a tour. */}
            {page !== "motion" && motionFile.motion && (
              <Tool label={TOUR_LABEL} render={<Button variant="quiet" size="icon-sm" nativeButton={false} render={<Link href={`${modulePageHref("motion", workspaceId, moduleId, viewing)}&${TOUR_PLAY}`} />} />}>
                <Clapperboard size={16} />
              </Tool>
            )}
            {canTour && motionFile.motion && (
              <Tool label={TOUR_LABEL} shortcut="tour" render={<Button variant="quiet" size="icon-sm" onClick={() => showcase.play()} />}>
                <Clapperboard size={16} />
              </Tool>
            )}
            <PlacementCard chosen={placement.chosen} placed={placement.placed} onChange={(change) => void placement.change(change)} onPick={facePick.start} view={view} />
            <DisplayMenu
              counters={counters}
              onCounters={(next) => choose({ counters: next })}
              grid={grid}
              onGrid={showGrid}
              smaller={hiding.smaller}
              small={hiding.small}
              onSmaller={hiding.hideSmaller}
              onMotion={page === "motion"}
            />
          </StageTools>
        </Away>
      )}
      {shown && (
        <div className={cn("pointer-events-none absolute bottom-3 left-3 flex flex-col items-start gap-2 max-md:bottom-16", ABOVE_DOCK, GLIDE, (touring || filming) && "invisible")}>
          <ViewCube view={view} dark={backdrop.dark} className="pointer-events-auto ml-2" />
          <Readouts square={square} cost={counting ? cost : undefined} counters={counters} />
        </div>
      )}
      {/* The chosen step's card, on the right. It glides aside as the chat opens: the room for the chat is part of
          this row, and the row slides over it while the chat is shut, so resizing the open chat moves the card at once. */}
      {page === "motion" && shown && !phone && (
        <div style={{ right: EDGE, transform: chatOpen ? undefined : `translateX(${EDGE + motionWidth}px)` }} className={cn("pointer-events-none absolute top-15 bottom-[calc(var(--dock,0px)+3.5rem)] flex transition-transform", GLIDE, touring && "invisible")}>
          <div ref={setCardPlace} className="flex h-full flex-col items-end">
            <AnimatePresence>{moveCard}</AnimatePresence>
          </div>
          <div style={{ width: EDGE + motionWidth }} className="shrink-0" />
        </div>
      )}
      {page === "motion" && shown && motionFile.motion && (
        <div className={cn("pointer-events-none absolute inset-x-3 bottom-3 flex flex-col", touring && "invisible")}>
          <TimelineDock
            view={view}
            state={motionFile}
            canEdit={canEdit}
            viewingWhy={viewingWhy}
            cardPlace={cardPlace}
            middles={middles}
            boxes={boxes}
            onAsk={(about) => chat.current?.ask(about)}
            onAskTour={() => chat.current?.write(TOUR_WORDS)}
            showcase={showcase}
            camera={cameraLine}
            part={chosenPart}
            kinora={{ ghost, pending: pending?.steps ?? null, acts }}
            clears={clears}
            onMark={setStepMarked}
            onArrow={setStepArrow}
            arrows={arrowChoices.chosen}
            {...(canEdit && { onArrows: arrowChoices.change })}
            onTrying={setTrying}
            phone={phone}
            onHeight={setDockHeight}
          />
        </div>
      )}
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
            className="float absolute inset-x-3 bottom-3 md:left-1/2 md:w-96 md:-translate-x-1/2 max-md:bottom-16"
          >
            <ProcessingCard job={job} parts={parts} canCancel={canEdit} busy={busy} onCancel={() => cancel(job.id)} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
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
  if (!revision && ofVersion) return { icon: FileBox, title: "This version's STEP file is gone", detail: "Someone deleted it from the module's folder. The version can't show or come back." };
  if (!revision) {
    return {
      icon: FileBox,
      title: "No STEP file yet",
      detail: "Import one on the Overview page. Its parts tree shows here within seconds.",
      action: (
        <Link href={overview} className={buttonVariants({ variant: "raised", size: "sm" })}>
          Go to Overview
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
    const title = job.kind === "scan" ? "Kinemate couldn't read the parts tree" : "Processing stopped";
    return { icon: TriangleAlert, title, detail: job.error?.message ?? "", action: button("Try again", job.kind) };
  }
  if (tree === null && !job) {
    return canEdit
      ? { icon: ListTree, title: "3D model on its way", detail: `The parts tree of ${revision} hasn't been read yet.`, action: button("Read the parts tree", "scan") }
      : { icon: ListTree, title: "3D model on its way", detail: `The parts tree of ${revision} shows once the builder's Kinemate has read it.` };
  }
  if (model && preview === "failed") {
    return {
      icon: MonitorX,
      title: "Kinemate couldn't open the 3D model",
      detail: "This browser couldn't show it. Reload to try again.",
      action: (
        <ActionButton icon={RefreshCWIcon} variant="raised" size="sm" onClick={() => window.location.reload()}>
          Reload
        </ActionButton>
      ),
    };
  }
  if (model) return { icon: LoaderCircle, busy: true, title: "Opening the 3D model", detail: "" };
  if (job?.step) return { icon: LoaderCircle, busy: true, title: "3D model on its way", detail: STEP_WORDS[job.step] };
  if (job) return { icon: LoaderCircle, busy: true, title: "3D model on its way", detail: job.state === "waiting" ? "Waiting its turn" : "" };
  if (tree && model === null) {
    return canEdit
      ? { icon: Box, title: "No 3D model yet", detail: `${revision} hasn't been processed.`, action: button("Process", "process") }
      : { icon: Box, title: "No 3D model yet", detail: `It shows once the builder's Kinemate has processed ${revision}.` };
  }
  return { icon: LoaderCircle, busy: true, title: "3D model on its way", detail: "" };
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
 * The selected part, and a way to select another or none. It starts as the part the address names,
 * and the address follows it as `?part=`, so a copied link or a reload opens with the same part
 * selected, also after a link to the other page of this stage, which keeps the selection. The
 * address changes in place: no page is loaded and Back never steps through selections. Escape
 * selects nothing, unless a menu or dialog is open, which Escape closes first.
 */
function useSelection(start: string | undefined) {
  const [selected, select] = useState<string | null>(start ?? null);
  const address = useSearchParams();
  useEffect(() => {
    if ((address.get("part") ?? null) === selected) return;
    const next = new URL(window.location.href);
    if (selected === null) next.searchParams.delete("part");
    else next.searchParams.set("part", selected);
    window.history.replaceState(null, "", next);
  }, [address, selected]);
  useEffect(() => {
    if (selected === null) return;
    const clear = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !menuOpen()) select(null);
    };
    window.addEventListener("keydown", clear);
    return () => window.removeEventListener("keydown", clear);
  }, [selected, select]);
  return { selected, select };
}

/**
 * H hides the selected part, or shows it when it is hidden, and Shift+H shows every hidden part.
 * I shows only the selected part, or the rest again when it already shows alone or nothing is
 * selected. Not while you type in a text field, nor while a menu or dialog is open, which takes the keys.
 */
function useHideKeys(selected: string | null, hiding: HiddenParts) {
  useStageKey((key, event) => {
    if (key === "i" && !event.shiftKey) hiding.showOnly(selected === null || hiding.only === selected ? null : selected);
    else if (key !== "h") return;
    else if (event.shiftKey) hiding.showAll();
    else if (selected !== null) hiding.toggle([selected]);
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

/** A adds the selected part to the chat. Not while you type in a text field, nor while a menu or dialog is open, which takes the keys. */
function useAddKey(selected: string | null, add: (path: string) => void) {
  useStageKey((key, event) => {
    if (key !== "a" || event.shiftKey || selected === null) return;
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
const LOOK_FROM: MenuEntry[] = ["Front", "Back", "Left", "Right", "Top", "Bottom"].map((label, at) => ({ label, keys: String(at + 1), id: String(at + 1) }));

/** How long an empty parts search waits after the pointer leaves the card, in ms. */
const LEAVE_MS = 400;

/**
 * The parts tree: a card floating on the left of the stage, or a drawer on a phone. The card folds
 * down to its title, and you drag its right edge to make it wider. Both are remembered. Its foot
 * says what is hidden, also while folded (`HiddenFoot`). A right-click on a row, or its "...",
 * opens the row's menu: `menuOf` a part or sub-assembly, or for a row of copies, open and hide.
 */
function TreePlace({
  nodes,
  revision,
  phone,
  away,
  look,
  change,
  selected,
  onSelect,
  hiding,
  fasteners,
  canEdit,
  menuOf,
  nameOf,
  chip,
  under,
}: {
  nodes: TreeFile["nodes"];
  revision: string;
  phone: boolean;
  /** True while the card steps aside, such as while the chat is open: then ⌘F is the browser's own search again. */
  away: boolean;
  look: TreeLook;
  change: (next: Partial<TreeLook>) => void;
  selected: string | null;
  onSelect: (path: string) => void;
  hiding: HiddenParts;
  fasteners: Fasteners;
  canEdit: boolean;
  menuOf: (path: string, more?: MenuEntry[]) => MenuEntry[];
  nameOf: (path: string) => string;
  /** In Camera view the card folds to a chip in place of its title: whether it is one now, and a way to change that. */
  chip?: { on: boolean; set: (on: boolean) => void };
  /** Takes the empty place right under the card. */
  under: (place: HTMLElement | null) => void;
}) {
  const { folded, width: panelWidth } = useFold();
  const parts = useMemo(() => partCount(nodes).toLocaleString(), [nodes]);
  const { dragging, edge } = useResizeEdge({ label: "Resize the parts tree", width: look.width, least: TREE_WIDTH.least, most: TREE_WIDTH.most, onWidth: (width) => change({ width }), onReset: () => change({ width: TREE_WIDTH.start }) });
  const title = (
    <>
      <h2 className={CARD_TITLE}>Parts</h2>
      <Tag>{parts}</Tag>
    </>
  );
  const state = usePartsTree(nodes, selected, hiding.isHidden);
  const { find } = state;
  const shut = look.shut && !chip;
  const openFind = (shown: boolean) => {
    if (shown && chip) chip.set(false);
    else if (shown && shut) change({ shut: false });
    find.show(shown);
  };
  const tools = (
    <>
      <Tool label="Collapse all" side="bottom" render={<Button variant="quiet" size="icon-sm" disabled={!state.canCollapse} onClick={state.collapse} />}>
        <ChevronsDownUp />
      </Tool>
      <Tool label="Search parts" shortcut="findPart" side="bottom" render={<Button variant="quiet" size="icon-sm" aria-pressed={find.shown} onClick={() => openFind(!find.shown)} />}>
        <Search />
      </Tool>
    </>
  );
  // An empty search shuts a moment after the pointer leaves the card, unless its filter menu is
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
  const rowMenu = (row: TreeRow): MenuEntry[] => {
    const openAll: MenuEntry[] = row.canOpen ? [{ label: "Open all inside", keys: "alt+click", onClick: () => state.toggle({ ...row, open: false }, true) }] : [];
    if (row.path !== null) return menuOf(row.path, row.kind === "assembly" ? openAll : []);
    // A row of copies stands for no one part: it only opens, and hides every copy at once.
    const hidden = row.paths.every(hiding.isHidden);
    return [{ label: row.open ? "Close" : "Open", onClick: () => state.toggle(row) }, ...openAll, copyNumber(row.label), "line", { label: `${hidden ? "Show" : "Hide"} ${row.copies.toLocaleString("en")} copies`, onClick: () => hiding.toggle(row.paths) }];
  };
  const tree = <PartsTree tree={state} label={`Parts of ${revision}`} selected={selected} onSelect={onSelect} isHidden={hiding.isHidden} onHide={hiding.toggle} onMenu={(row, at) => setMenu({ row, at })} menuFor={menu?.row.key ?? null} showingOnly={hiding.only !== null} />;
  const foot = <HiddenFoot hiding={hiding} fasteners={fasteners} canEdit={canEdit} selected={selected} nameOf={nameOf} onSelect={onSelect} />;
  const rowMenuShown = <PartMenu anchor={menu?.at ?? null} entries={menu ? rowMenu(menu.row) : []} onClose={() => setMenu(null)} />;

  if (!phone) {
    return (
      // The open side panel lies over the stage, so the tree steps out from under it, and gets no wider than the stage that is left.
      <div
        style={{ maxWidth: `calc(100% - ${2 * EDGE + (folded ? 0 : panelWidth)}px)`, transform: folded ? undefined : `translateX(${panelWidth}px)` }}
        className={cn("pointer-events-none absolute top-15 left-3 flex max-h-[calc(100%-256px-var(--dock,0px))] flex-col gap-3 transition-transform *:pointer-events-auto", GLIDE)}
      >
      {chip && (
        <div inert={!chip.on} className={cn("menu absolute top-0 left-0 p-1 transition-[opacity,visibility]", GLIDE, !chip.on && "invisible opacity-0")}>
          <Tool label="Parts" side="bottom" render={<Button variant="quiet" size="icon-sm" onClick={() => chip.set(false)} />}>
            <ListTree size={16} />
          </Tool>
        </div>
      )}
      <section
        aria-label="Parts tree"
        inert={chip?.on}
        onPointerEnter={stay}
        onPointerLeave={leave}
        style={{ width: look.width }}
        className={cn("menu relative flex min-h-12 max-w-full flex-col overflow-hidden transition-[opacity,visibility]", GLIDE, dragging && "select-none", chip?.on && "invisible opacity-0")}
      >
        <div className={CARD_TITLE_ROW}>
          {title}
          <div className="ml-auto flex shrink-0 items-center">
            {tools}
            <Button variant="quiet" size="icon-sm" aria-label={shut ? "Show the parts" : "Fold the parts"} aria-expanded={!shut} onClick={() => (chip ? chip.set(true) : change({ shut: !look.shut }))}>
              <ChevronDown className={cn("transition-transform", GLIDE, shut && "-rotate-90")} />
            </Button>
          </div>
        </div>
        {/* One grid row that goes from all the room to none, so the card folds smoothly at any height. Folded, the rows are gone for readers too, once the fold ends. */}
        <div inert={shut} className={cn("grid min-h-0 flex-auto transition-[grid-template-rows]", GLIDE, shut ? "grid-rows-[0fr]" : "grid-rows-[1fr]")}>
          <div className={cn("flex min-h-0 flex-col overflow-hidden transition-[visibility] duration-300", shut && "invisible")}>
            {tree}
          </div>
        </div>
        {foot}
        {rowMenuShown}
        <div {...edge} className="focus-ring absolute inset-y-3 right-0 w-2 cursor-col-resize touch-none" />
      </section>
      {/* On a low window an open tree needs the room itself, and beside a folded one the picture is smaller. */}
      <div ref={under} className={cn("w-72 max-w-full shrink-0 empty:hidden [@media(max-height:800px)]:w-52", !shut && "[@media(max-height:1000px)]:hidden")} />
      </div>
    );
  }
  return (
    <StageDrawer
      label="Parts tree"
      trigger={<>Parts <Tag>{parts}</Tag></>}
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

/** The rows the parts card shows while its tree is read: how deep each sits and how long its name is. */
/**
 * The rows of the loading parts card, shaped like a real tree: the machine, then its parts one level
 * in. Each is [depth, opens, name length, copies chip]. Ten rows, as many as a tree shows at first.
 */
const SKELETON_ROWS: readonly (readonly [depth: number, opens: boolean, length: number, copies: boolean])[] = [
  [0, true, 132, false],
  [1, true, 88, false],
  [1, true, 104, true],
  [1, true, 98, true],
  [1, true, 112, false],
  [1, true, 92, false],
  [1, true, 108, true],
  [1, true, 72, true],
  [1, false, 96, false],
  [1, false, 120, false],
];

/**
 * The parts card while the parts tree is read: the shape of a real tree, with arrows, icons, names,
 * copies chips and the guide line, where the tree will be, so the page doesn't jump when
 * the tree comes. A light sweeps down it on a slant: each row starts a little later.
 */
function TreeSkeleton({ width }: { width: number }) {
  const { folded, width: panelWidth } = useFold();
  // Each row starts its sweep 12 px later than the one above, so the light leans like its band.
  const lag = (row: number) => row * 12;
  return (
    <section
      aria-label="Parts tree"
      aria-busy
      style={{ width, maxWidth: `calc(100% - ${2 * EDGE + (folded ? 0 : panelWidth)}px)`, transform: folded ? undefined : `translateX(${panelWidth}px)` }}
      className={cn("menu absolute top-15 left-3 flex flex-col overflow-hidden transition-transform", GLIDE)}
    >
      <div className={cn(CARD_TITLE_ROW, "gap-2")}>
        <h2 className={CARD_TITLE}>Parts</h2>
        <Skel at={72} corner="md" className="h-4.5 w-8" />
      </div>
      <div aria-hidden className="relative flex flex-col px-2 pb-2">
        <span className="absolute top-7 bottom-2 left-[19px] w-px bg-(--edge)" />
        {SKELETON_ROWS.map(([depth, opens, length, copies], row) => {
          const arrow = 14 + depth * 13;
          return (
            <div key={row} className="relative flex h-7 items-center gap-1.5" style={{ paddingLeft: arrow - 8 }}>
              {opens ? <Skel at={arrow + lag(row)} className="size-2.5" /> : <span className="size-2.5 shrink-0" />}
              <Skel at={arrow + 16 + lag(row)} className="size-3.5" />
              <Skel at={arrow + 36 + lag(row)} className="h-2.5" style={{ width: length }} />
              {copies && <Skel at={203 + lag(row)} corner="md" className="absolute left-[195px] h-4.5 w-7" />}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/**
 * A card floating on the right of the stage, such as the look settings or the Motion chat, or a
 * drawer on a phone. You drag the card's left edge, named `resize`, to change its width within `range`, and the
 * browser remembers it. `children` draws what is inside, with its own title row or without, in a
 * drawer, which has `drawerTitle`.
 */
function SidePlace({
  label,
  resize,
  phone,
  width,
  onWidth,
  range,
  right = EDGE,
  open,
  tall = false,
  drawer,
  drawerTitle,
  children,
}: {
  label: string;
  resize: string;
  phone: boolean;
  width: number;
  onWidth: (width: number) => void;
  range: WidthRange;
  /** How far the card stands from the stage's right edge, in pixels: further when another card is right of it. */
  right?: number;
  /** For a card that opens and shuts, such as the chat: it unfolds upward from its foot, and folds back down. */
  open?: boolean;
  /** Whether the card always reaches down to the tools bar, not only as far as what is inside. */
  tall?: boolean;
  /** For a drawer that something else opens, such as the Chat button, in place of its own button. */
  drawer?: { open: boolean; onOpenChange: (open: boolean) => void };
  drawerTitle: ReactNode;
  children: (titled: boolean) => ReactNode;
}) {
  const { dragging, edge } = useResizeEdge({ label: resize, side: "left", width, least: range.least, most: range.most, onWidth, onReset: () => onWidth(range.start) });
  const still = useReducedMotion();
  /** Shut and done folding, so it is out of sight. */
  const [gone, setGone] = useState(open === false);
  if (open && gone) setGone(false);
  if (!phone) {
    return (
      <motion.section
        aria-label={label}
        inert={open === false}
        style={{ width, right, maxWidth: `calc(100% - ${right + EDGE}px)` }}
        initial={false}
        animate={open === undefined ? undefined : open ? UNFOLDED : FOLDED}
        transition={still ? { duration: 0 } : open ? { clipPath: { duration: 0.75, ease: FLUID, delay: 0.05 }, opacity: { duration: 0.2 } } : { clipPath: { duration: 0.6, ease: FLUID }, opacity: { duration: 0.25, delay: 0.3 } }}
        onAnimationComplete={() => open === false && setGone(true)}
        className={cn("menu absolute top-15 flex flex-col overflow-hidden p-0", tall ? "bottom-[calc(var(--dock,0px)+3.5rem)]" : "max-h-[calc(100%-7.25rem-var(--dock,0px))]", gone && "invisible", dragging && "select-none")}
      >
        {children(true)}
        <div {...edge} className="focus-ring absolute inset-y-3 left-0 w-2 cursor-col-resize touch-none" />
      </motion.section>
    );
  }
  return (
    <StageDrawer label={label} trigger={drawer ? undefined : label} title={drawerTitle} {...drawer}>
      {children(false)}
    </StageDrawer>
  );
}

/** The menu line that copies a part's name without its copy number, which in most files is its part number. */
const copyNumber = (name: string): MenuEntry => ({
  label: "Copy part number",
  onClick: () => {
    const number = designName(name);
    navigator.clipboard.writeText(number).then(
      () => toast.success(`Copied ${number}`),
      () => toast.error("Kinemate couldn't copy the part number."),
    );
  },
});

/** The curve a card unfolds on: a quick start and a long, fluid stop. */
const FLUID = [0.22, 1, 0.36, 1] as const;
/** An open card's clip reaches past its edges, so its shadow shows whole. Shut, only its foot is left, where the bar was. */
const UNFOLDED = { clipPath: "inset(-10% -48px -48px -48px round 12px)", opacity: 1 };
const FOLDED = { clipPath: "inset(90% 0px 0px 0px round 12px)", opacity: 0 };

/**
 * Cards that step aside while you ask Kinora or read the chat: they fade out, and come back as they
 * were. Only see-through-ness changes, so the 3D view never stutters, and the cards keep their place.
 */
function Away({ away, children }: { away: boolean; children: ReactNode }) {
  return (
    <div inert={away} className={cn("transition-[opacity,visibility]", GLIDE, away && "invisible opacity-0")}>
      {children}
    </div>
  );
}

/**
 * A drawer over the stage on a phone, opened by a button at the bottom left, or by something else
 * through `open`. A dialog, so Escape closes it and focus stays inside while it is open.
 */
function StageDrawer({ label, trigger, title, open, onOpenChange, children }: { label: string; trigger?: ReactNode; title?: ReactNode; open?: boolean; onOpenChange?: (open: boolean) => void; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger render={<Button variant="raised" size="sm" className="absolute bottom-3 left-3" />}>{trigger}</DialogTrigger>}
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Popup
          aria-label={label}
          className="float fixed inset-x-2 bottom-2 z-50 flex max-h-[75dvh] flex-col overflow-hidden outline-none transition-transform duration-300 ease-out data-ending-style:translate-y-full data-starting-style:translate-y-full"
        >
          <div className="flex items-center pr-2.5">
            <div className="flex h-band min-w-0 flex-1 items-center gap-2 px-4">{title}</div>
            <DialogClose render={<Button variant="quiet" size="icon-sm" aria-label={`Close ${label.toLowerCase()}`} />}>
              <XIcon size={16} />
            </DialogClose>
          </div>
          {children}
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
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
