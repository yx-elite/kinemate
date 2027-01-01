import { z } from "zod";
import { CycleId, CYCLES_MAX, FIRST_CYCLE } from "./cycle-id.ts";

/** The room around the machine: it lights it and shows in shiny surfaces. */
export const Scene = z.enum(["studio", "workshop", "warehouse", "lab", "hall", "photo-studio"]);
export type Scene = z.infer<typeof Scene>;

/** Where the sun stands, as a ready-made choice. */
export const Sun = z.enum(["overhead", "morning", "side", "backlit"]);
export type Sun = z.infer<typeof Sun>;

/** How bright light becomes screen colours: "punchy" has strong contrast, "natural" is softer. */
export const Tone = z.enum(["punchy", "natural"]);
export type Tone = z.infer<typeof Tone>;

/** A colour as #RRGGBB. */
const Colour = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** The limits of each light setting that is a number, for the file and for the sliders. */
export const LIGHT_LIMITS = {
  brightness: { min: 0.3, max: 2, step: 0.05 },
  sunDirection: { min: 0, max: 360, step: 5 },
  sunHeight: { min: 5, max: 90, step: 1 },
  sunStrength: { min: 0, max: 3, step: 0.1 },
  shadowSoftness: { min: 0, max: 10, step: 0.5 },
  reflections: { min: 0, max: 2, step: 0.05 },
  fill: { min: 0, max: 2, step: 0.05 },
} as const;

const within = ({ min, max }: { min: number; max: number }) => z.number().min(min).max(max);

/**
 * The light on the machine. Every field is a choice someone made; what is absent comes from
 * `LIGHT_DEFAULTS`, and the sun's direction and height from the chosen `sun`.
 */
export const Light = z
  .object({
    scene: Scene,
    sun: Sun,
    /** The camera's exposure. */
    brightness: within(LIGHT_LIMITS.brightness),
    /** Where the sun stands around the machine, in degrees from the X axis toward the Y axis, seen from above. */
    sunDirection: within(LIGHT_LIMITS.sunDirection),
    /** How high the sun stands above the floor, in degrees. */
    sunHeight: within(LIGHT_LIMITS.sunHeight),
    sunStrength: within(LIGHT_LIMITS.sunStrength),
    sunColour: Colour,
    shadowSoftness: within(LIGHT_LIMITS.shadowSoftness),
    /** How strongly the scene lights the machine and shows in it. */
    reflections: within(LIGHT_LIMITS.reflections),
    /** The cooler light from the side away from the sun. */
    fill: within(LIGHT_LIMITS.fill),
    tone: Tone,
  })
  .partial();
export type Light = z.infer<typeof Light>;

/** Where each ready-made sun stands. */
export const SUNS: Record<Sun, { sunDirection: number; sunHeight: number }> = {
  overhead: { sunDirection: 305, sunHeight: 62 },
  morning: { sunDirection: 335, sunHeight: 26 },
  side: { sunDirection: 20, sunHeight: 40 },
  backlit: { sunDirection: 125, sunHeight: 38 },
};

/** The light of a module nobody has changed. */
export const LIGHT_DEFAULTS = {
  scene: "studio",
  sun: "overhead",
  brightness: 0.9,
  sunStrength: 2.4,
  /** A touch warm, as a lamp. */
  sunColour: "#fff6ea",
  shadowSoftness: 8,
  reflections: 0.75,
  fill: 0.5,
  tone: "punchy",
} as const satisfies Light;

/** A light with every setting filled in. */
export type Lit = Required<Light>;

/** The light as it shows: the choices, then the chosen sun's place, then the defaults. */
export function litBy(light: Light = {}): Lit {
  const chosen = { ...LIGHT_DEFAULTS, ...light };
  return { ...SUNS[chosen.sun], ...chosen };
}

/** How fine the picture is drawn. "automatic" starts at high and steps down by itself when the picture gets slow. */
export const Preset = z.enum(["automatic", "standard", "high", "ultra"]);
export type Preset = z.infer<typeof Preset>;

/** A quality the picture can be drawn at. */
export type Level = Exclude<Preset, "automatic">;

/** Pixels drawn for each pixel of the screen, along one side. */
export const SHARPNESSES = [0.5, 0.75, 1, 1.5, 2] as const;
/** Pixels along one side of the picture the shadow is drawn from. */
export const SHADOW_DETAILS = [1024, 2048, 4096] as const;

const oneOf = <const T extends readonly number[]>(values: T) => z.number().refine((value): value is T[number] => values.includes(value));

/**
 * How fine the machine is drawn. Every field is a choice someone made; what is absent comes from
 * `QUALITY_DEFAULTS`, and the sharpness and shadow detail from the level.
 */
export const Quality = z
  .object({
    preset: Preset,
    sharpness: oneOf(SHARPNESSES),
    shadowDetail: oneOf(SHADOW_DETAILS),
    /** Whether the machine's shadow falls on the floor. */
    floorShadow: z.boolean(),
  })
  .partial();
export type Quality = z.infer<typeof Quality>;

/** What each level draws. */
export const LEVELS: Record<Level, { sharpness: (typeof SHARPNESSES)[number]; shadowDetail: (typeof SHADOW_DETAILS)[number] }> = {
  standard: { sharpness: 0.75, shadowDetail: 1024 },
  high: { sharpness: 1, shadowDetail: 2048 },
  ultra: { sharpness: 1.5, shadowDetail: 4096 },
};

/** The quality of a module nobody has changed. */
export const QUALITY_DEFAULTS = { preset: "automatic", floorShadow: true } as const satisfies Quality;

/** A quality with every setting filled in, and the level it is drawn at. */
export type Graded = Required<Quality> & { level: Level };

/**
 * The quality as it shows: the choices, then the level's own values, then the defaults. "automatic"
 * is high, or standard once the picture was `slow`.
 */
export function gradedBy(quality: Quality = {}, slow = false): Graded {
  const chosen = { ...QUALITY_DEFAULTS, ...quality };
  const level = chosen.preset === "automatic" ? (slow ? "standard" : "high") : chosen.preset;
  return { ...LEVELS[level], ...chosen, level };
}

/**
 * What shows behind the machine. "page" is the page's own stage, which follows the theme. The
 * studios are a wall that fades to the top over a round floor. "factory" is a factory hall built in
 * 3D around the machine, at real size. "scene" is the photo of the room that lights the machine.
 * "colour" is a colour of your own.
 */
export const Backdrop = z.enum(["page", "studio", "studio-soft", "studio-dark", "studio-dark-soft", "factory", "scene", "colour"]);
export type Backdrop = z.infer<typeof Backdrop>;

/** A side of the factory around the machine, as the workspace's axes go: left is -X, right +X, back +Y, front -Y. */
export const FactorySide = z.enum(["left", "right", "back", "front"]);
export type FactorySide = z.infer<typeof FactorySide>;

/**
 * What stands on one side of the machine, out from its aisle line: pallet racks, workbenches with
 * pegboards and tool cabinets, the wall's roller doors with pallets waiting in front of them, a
 * wide gate through the wall with no door, or nothing but empty floor. A new kind of side is one
 * more name here and one builder in the viewer.
 */
export const Zone = z.enum(["racks", "benches", "dock", "gate", "open"]);
export type Zone = z.infer<typeof Zone>;

/** How full the factory's racks are. */
export const Fill = z.enum(["empty", "half", "full"]);
export type Fill = z.infer<typeof Fill>;

/** The factory's floor: grey concrete with yellow lines, or epoxy, a smooth paint in the colour you choose. */
export const FactoryFloor = z.enum(["concrete", "epoxy"]);
export type FactoryFloor = z.infer<typeof FactoryFloor>;

/** The limits of the factory's numbers, for the file and for the controls. */
export const FACTORY_LIMITS = {
  /** Metres between the machine's side and the yellow aisle line in front of the racks. */
  space: { min: 1, max: 20, step: 0.1 },
  /** Shelf levels in each rack. */
  levels: { min: 2, max: 5 },
} as const;

/**
 * The factory hall around the machine. Every field is a choice someone made; what is absent comes
 * from `FACTORY_DEFAULTS`. `zones` says what stands on each side; `levels` and `fill` are for every
 * side with racks.
 */
export const Factory = z
  .object({
    space: within(FACTORY_LIMITS.space),
    zones: z.object({ left: Zone, right: Zone, back: Zone, front: Zone }).partial(),
    levels: z.number().int().min(FACTORY_LIMITS.levels.min).max(FACTORY_LIMITS.levels.max),
    fill: Fill,
    floor: FactoryFloor,
    /** The colour of the epoxy floor. Kept while the floor is concrete. */
    epoxy: Colour,
    crane: z.boolean(),
  })
  .partial();
export type Factory = z.infer<typeof Factory>;

/** A factory with every setting filled in. */
export type FactoryLayout = { space: number; zones: Record<FactorySide, Zone>; levels: number; fill: Fill; floor: FactoryFloor; epoxy: string; crane: boolean };

/** The factory nobody has changed: racks on three sides, open at the front, where the camera starts. */
export const FACTORY_DEFAULTS: FactoryLayout = { space: 4, zones: { left: "racks", right: "racks", back: "racks", front: "open" }, levels: 4, fill: "half", floor: "concrete", epoxy: "#8b9391", crane: false };

/** The factory as it shows: the choices, then the defaults. */
export const laidOutBy = (factory: Factory = {}): FactoryLayout => ({ ...FACTORY_DEFAULTS, ...factory, zones: { ...FACTORY_DEFAULTS.zones, ...factory.zones } });

/**
 * The background behind the machine. Every field is a choice someone made; what is absent comes
 * from `BACKGROUND_DEFAULTS`. The colour and the factory are kept while another backdrop shows, so
 * they come back as you left them.
 */
export const Background = z.object({ backdrop: Backdrop, colour: Colour, factory: Factory }).partial();
export type Background = z.infer<typeof Background>;

/** The background of a module nobody has changed. */
export const BACKGROUND_DEFAULTS = { backdrop: "page", colour: "#dfe3ea" } as const satisfies Background;

/** The background as it shows: the choices, then the defaults. */
export const backedBy = (background: Background = {}): Required<Omit<Background, "factory">> & Pick<Background, "factory"> => ({ ...BACKGROUND_DEFAULTS, ...background });

/**
 * How the machine is drawn: `shaded` in the colours and light of the Look page, `outline` as a line drawing,
 * `realistic` as in a photo, with soft shadows, worn surfaces and a floor that mirrors, or `raytraced`, a still
 * picture made by following light, over the realistic one each time the view rests. Where that can't be, it is realistic.
 */
export const VisualStyle = z.enum(["shaded", "outline", "realistic", "raytraced"]);
export type VisualStyle = z.infer<typeof VisualStyle>;

/** The visual style someone chose. Absent, `styledBy` says which one shows. */
export const Style = z.object({ visual: VisualStyle }).partial();
export type Style = z.infer<typeof Style>;

/** The visual style that shows: the choice, or shaded. */
export const styledBy = (style: Style = {}): VisualStyle => style.visual ?? "shaded";

/** A style that can follow a view that moves. A ray traced picture takes seconds: realistic stands in for it, and also in what is shared. */
export const LiveStyle = VisualStyle.exclude(["raytraced"]);
export type LiveStyle = z.infer<typeof LiveStyle>;
export const liveStyle = (style: VisualStyle): LiveStyle => (style === "raytraced" ? "realistic" : style);

/** What a part is made of, as someone chose it. Kinemate's own guess from the CAD colour is never saved. */
export const Finish = z.enum(["aluminium", "steel", "polished", "paint", "plastic", "rubber", "glass", "checker-plate", "light-beam"]);
export type Finish = z.infer<typeof Finish>;

/** A material someone chose: its finish, and its colour when that is not the finish's own. Paint and plastic without one keep the CAD colour. */
export const MaterialChoice = z.object({ finish: Finish, colour: Colour.optional() });
export type MaterialChoice = z.infer<typeof MaterialChoice>;

/** A CAD colour as a key: #rrggbb in small letters, as the STEP file gave it. */
const CadColour = z.string().regex(/^#[0-9a-f]{6}$/);

/**
 * The materials someone chose. `byColour` changes every part of one CAD colour. `byPart` changes
 * one part, or every part under a sub-assembly, by its path, and wins over its colour's choice. It
 * changes every copy too, wherever it sits, as in the design program: the key is the path of the
 * copy it was made on. What is absent, Kinemate guesses from the CAD colour.
 */
export const Materials = z.object({ byColour: z.record(CadColour, MaterialChoice), byPart: z.record(z.string().min(1), MaterialChoice) }).partial();
export type Materials = z.infer<typeof Materials>;

/**
 * The builder's answers to "is this part a fastener?", by the part's name: true is a fastener, false
 * is not. An answer wins over what Kinemate found, and holds for a part of the same name in the next
 * STEP revision.
 */
export const FastenerMarks = z.record(z.string(), z.boolean());
export type FastenerMarks = z.infer<typeof FastenerMarks>;

/** How many saved views, from the top of the list, have a key: Shift and 1 to 9. */
export const VIEW_KEYS = 9;

/** The longest name a saved view may have. */
export const VIEW_NAME_MAX = 40;

/** The most views one module keeps: far more than anyone needs, and look.json stays small. */
export const VIEWS_MAX = 200;

const Point = z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]);

/**
 * A cut through the machine: a flat plane, in metres, in the machine's own frame, as a saved view's
 * camera. It keeps what lies behind the plane, where a point p has p · normal ≤ at, and cuts away
 * what lies in front of it, the side `normal` points to. `normal` is one unit long.
 */
export const SectionCut = z.object({
  normal: Point.refine(([x, y, z]) => Math.abs(Math.hypot(x, y, z) - 1) < 1e-6, "A cut's normal is one unit long."),
  at: z.number().finite(),
});
export type SectionCut = z.infer<typeof SectionCut>;

/** The most parts one saved view frames. */
export const VIEW_PARTS_MAX = 200;

/**
 * One saved view: an id that stays when it is renamed or moved, its name, where the camera stands
 * and what it looks at. In metres, in the machine's own frame (the axes of its drawing), so the
 * view stays on the machine when its placement changes. `parts` says what the view is for: the
 * paths of the parts it shows. A view with them frames those parts afresh each time, from the side
 * its camera looks from, so it stays right after a new STEP revision. Without them, or when none of
 * them shows, the camera goes where it was saved. With `cut`, the view cuts the machine there.
 */
export const SavedView = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(VIEW_NAME_MAX),
  position: Point,
  target: Point,
  parts: z.array(z.string().min(1)).min(1).max(VIEW_PARTS_MAX).optional(),
  cut: SectionCut.optional(),
});
export type SavedView = z.infer<typeof SavedView>;

/** The most views Kinora suggests at once: as many as have keys. */
export const VIEWS_SUGGESTED_MAX = VIEW_KEYS;

const Toward = z.literal([-1, 0, 1]);

/**
 * A view Kinora suggests: its name, the paths of the parts it is for, and the side it looks from,
 * in the drawing's own axes. Each part of `from` is -1, 0 or 1, as the view cube's faces, edges and
 * corners, such as [1, -1, 1] from +X, -Y and +Z at once. The page works out where the camera
 * stands, and a view you add from it is a saved view with these `parts`. With `cut`, the view cuts
 * the machine through the middle of its parts, square to the side it looks from, so what stands in
 * front of them is cut away, such as a guard round a lift.
 */
export const SuggestedView = z.object({
  name: z.string().trim().min(1).max(VIEW_NAME_MAX),
  parts: z.array(z.string().min(1)).min(1).max(VIEW_PARTS_MAX),
  from: z.tuple([Toward, Toward, Toward]).refine((from) => from.some((part) => part !== 0), "A view looks from some side."),
  cut: z.boolean().optional(),
});
export type SuggestedView = z.infer<typeof SuggestedView>;

/** What `suggest_views` takes: one to nine views. */
export const SuggestedViews = z.array(SuggestedView).min(1).max(VIEWS_SUGGESTED_MAX);
export type SuggestedViews = z.infer<typeof SuggestedViews>;

/** The builder's saved views, in the builder's order: the first nine have keys. */
export const SavedViews = z
  .array(SavedView)
  .max(VIEWS_MAX)
  .refine((views) => new Set(views.map((view) => view.id)).size === views.length, "Two saved views have the same id.");
export type SavedViews = z.infer<typeof SavedViews>;

/** How a shot of the showcase tour moves the camera while its step plays, as a film camera moves. */
export const TOUR_MOVES = ["push", "orbit", "crane", "slide", "pull"] as const;
/**
 * `push` comes closer, `orbit` circles round what it shows, `crane` rises, `slide` travels sideways,
 * and `pull` goes back to show more.
 */
export const TourMove = z.enum(TOUR_MOVES);
export type TourMove = z.infer<typeof TourMove>;
/** What a shot's camera does: one of the moves, or `hold`, which keeps it still. */
export const ShotMove = z.enum(["hold", ...TOUR_MOVES]);
export type ShotMove = z.infer<typeof ShotMove>;

/**
 * How the tour goes into a shot from the one before: the camera `glide`s there, `cut`s to it at once,
 * or the picture `fade`s to dark and back while the camera jumps.
 */
export const TOUR_TRANSITIONS = ["glide", "cut", "fade"] as const;
export const TourTransition = z.enum(TOUR_TRANSITIONS);
export type TourTransition = z.infer<typeof TourTransition>;

/**
 * What a shot draws see-through while it shows: `auto`, every part between its camera and what it
 * looks at, found once for the whole shot; or the parts at these paths.
 */
export const ShotSeeThrough = z.union([z.literal("auto"), z.array(z.string().min(1)).min(1).max(VIEW_PARTS_MAX)]);
export type ShotSeeThrough = z.infer<typeof ShotSeeThrough>;

/** How the tour shows its words: `cinema` large over the picture, `caption` in the bar under it, `callout` in a note beside the part. */
export const TourLook = z.enum(["cinema", "caption", "callout"]);
export type TourLook = z.infer<typeof TourLook>;

/** The most shots of a tour Kinora suggests or Kinemate makes. */
export const TOUR_SHOTS_MAX = 20;
/** The most shots of a tour the builder keeps: one Kinemate made may be full already, and still take more. */
export const SHOTS_MAX = 100;
/** The most tours a module keeps, and the longest name of one. */
export const TOURS_MAX = 20;
export const TOUR_NAME_MAX = 40;
/** The longest title of a shot. */
export const TOUR_TITLE_MAX = 48;
/** The most words of a shot, in characters: one or two short sentences. */
export const TOUR_WORDS_MAX = 200;
/** How long a shot Kinora suggests or Kinemate makes lasts, in seconds, once the camera got there. */
export const TOUR_SECONDS = { least: 3, most: 30 } as const;
/** How long a shot the builder keeps may last, in seconds: it can stay for minutes, as a long step may take them. */
export const SHOT_SECONDS = { least: 1, most: 600 } as const;

/** The side a camera looks from, in the drawing's own axes: -1, 0 or 1 along each, as the view cube's faces, edges and corners. */
const From = z.tuple([Toward, Toward, Toward]).refine((from) => from.some((part) => part !== 0), "A shot looks from some side.");

/** Where a shot's camera stands and the point it looks at, in mm in the drawing's own axes, as the part list gives places. */
const ShotPose = z
  .object({ position: Point, target: Point })
  .refine(({ position, target }) => Math.hypot(...position.map((at, axis) => at - target[axis]!)) >= 1, "A camera stands away from what it looks at.");

/**
 * A camera a shot sets itself, as a film camera on a dolly: it stands at `start` as the shot begins
 * and glides to `end` through the shot, what it looks at moving with it. With both in the same place,
 * the shot's `move` goes through that view instead, unless the camera follows something. A shot with
 * one frames nothing by itself: its parts and side are kept for when the camera is taken off.
 *
 * With `follow`, the id of a carried thing or a moving group, or the path of a part or sub-assembly
 * inside one, the poses are where the camera stands with the cycle at the shot's step start (0 s for
 * a shot with no step), and the whole camera moves with the middle of what it follows as the cycle
 * plays on: a product filmed on its way stays in the picture, and so does a gripper at the end of a
 * turning arm.
 */
export const ShotCamera = z.object({ start: ShotPose, end: ShotPose, follow: z.string().min(1).optional() });
export type ShotCamera = z.infer<typeof ShotCamera>;

/** How many points a walk goes through, and how high over the floor its camera is, in mm: a grown person's eyes, unless you say. */
export const WALK_POINTS = { least: 2, most: 12 } as const;
export const EYE_HEIGHT = { least: 300, most: 5000, usual: 1600 } as const;

/** A point a walk goes through: a place on the floor, in mm in the drawing's own axes, and what the camera looks at there. */
const WalkPoint = z.object({ at: Point, looks: z.string().min(1).optional() });
export type WalkPoint = z.infer<typeof WalkPoint>;

/**
 * A camera that walks, as a person would carry it: through `points` on the floor in one smooth way, at an
 * even pace, `eye` mm above them. At each point it looks at `looks`, the id of a carried thing or a moving
 * group, or the path of a part or sub-assembly, or straight ahead without it. Between two points it
 * turns from the one to the other.
 */
export const ShotWalk = z.object({
  points: z.array(WalkPoint).min(WALK_POINTS.least).max(WALK_POINTS.most),
  eye: z.number().min(EYE_HEIGHT.least).max(EYE_HEIGHT.most),
});
export type ShotWalk = z.infer<typeof ShotWalk>;

/** A shot's own camera: from one view to another, or a walk. */
const OwnCamera = z.union([ShotCamera, ShotWalk]);

/** The most parts a tour, or one of its shots, hides: every copy of a row counts, and a big machine has 16,000 parts. */
const HIDDEN_MAX = 20_000;
/** Parts a film hides or shows again, by path. A sub-assembly stands for every part inside it. */
export const HiddenParts = z.array(z.string().min(1)).min(1).max(HIDDEN_MAX);

/** What a shot of the tour is, without the id the tour keeps it by: the shape Kinora suggests. */
const ShotFields = z.object({
  title: z.string().trim().min(1).max(TOUR_TITLE_MAX),
  words: z.string().trim().min(1).max(TOUR_WORDS_MAX).optional(),
  parts: z.array(z.string().min(1)).min(1).max(VIEW_PARTS_MAX).optional(),
  from: From,
  move: ShotMove,
  step: z.string().min(1).optional(),
  seconds: z.number().min(TOUR_SECONDS.least).max(TOUR_SECONDS.most),
  camera: OwnCamera.optional(),
  transition: TourTransition.optional(),
  seeThrough: ShotSeeThrough.optional(),
  hides: HiddenParts.optional(),
  shows: HiddenParts.optional(),
});

/** What the tour keeps a shot by. */
export const ShotId = z.string().min(1).max(40);

/**
 * One shot of the showcase tour: a title and a few words that say what it shows, the parts it frames
 * (the whole machine without them), the side it looks from, how the camera moves, and how long it
 * lasts once the camera got there. With `camera`, the shot's own camera goes from its start to its
 * end instead, or walks. With `step`, the shot is that step's, and shows its parts. `transition` is how the tour
 * goes into it from the shot before, or from where the camera stands as the tour starts: it glides there
 * when left out. With `seeThrough`, parts in the way turn see-through while it shows. `hides` are the parts
 * it hides beside those the whole tour hides, and `shows` the ones of those it shows again: see `filmHides`.
 *
 * `at` is where it stands on the tour's line: the seconds from its step's start to the moment the camera
 * is there, below 0 when it is there before, or from the start of the cycle for a shot of no step.
 * `cycle` is the loop of the cycle it stands in, counted from 1, the first when left out. A shot with no
 * `at` finds its place after the one before it (`onLine` in `tour.ts`).
 */
export const TourShot = ShotFields.extend({
  id: ShotId,
  seconds: z.number().min(SHOT_SECONDS.least).max(SHOT_SECONDS.most),
  at: z.number().optional(),
  cycle: z.number().int().min(1).optional(),
});
export type TourShot = z.infer<typeof TourShot>;

/** Where a shot's camera stands as the shot starts and as it ends, in mm in the drawing's axes, however it is framed. */
export const ShotEnds = z.object({ start: ShotPose, end: ShotPose });
export type ShotEnds = z.infer<typeof ShotEnds>;

/**
 * One shot a change of Kinora's touched: as it was, and as it is after. Null for a shot that wasn't there
 * yet, or is gone. `stood` is where its camera stood before, as the page said with your message: a shot
 * that Kinemate frames doesn't say so itself. `lasts` is how many seconds the film stays on it, before and
 * after: up to a second longer than the shot says, when the next one follows it.
 */
export const ChangedShot = z.object({ id: ShotId, before: TourShot.nullable(), after: TourShot.nullable(), stood: ShotEnds.optional(), lasts: z.object({ before: z.number(), after: z.number() }).partial().optional() });
export type ChangedShot = z.infer<typeof ChangedShot>;

/** What the whole tour hides, before and after a change of Kinora's. Null for nothing. `shown` are the parts it brought back: one out of a hidden sub-assembly leaves all the others of it in `after`, by themselves. */
export const ChangedHides = z.object({ before: HiddenParts.nullable(), after: HiddenParts.nullable(), shown: HiddenParts.optional() });
export type ChangedHides = z.infer<typeof ChangedHides>;

/** What a module keeps a tour by. */
export const TourId = z.string().min(1).max(40);
const TourName = z.string().trim().min(1).max(TOUR_NAME_MAX);

/**
 * The tour that was open when you sent your message to Kinora, by its id and the name the page shows, and
 * its shots as the page shows them: the helper can't make the tour of the motion itself, as the 3D view
 * looks along it. `shown` says where the camera of each shot stands, by the shot's id: one that Kinemate
 * frames doesn't say so itself.
 */
export const SentLine = z.object({ tour: z.object({ id: TourId, name: TourName }), shots: z.array(TourShot).max(SHOTS_MAX), shown: z.record(ShotId, ShotEnds) });
export type SentLine = z.infer<typeof SentLine>;

/**
 * The camera line of the tour `name`, as Kinora reads it: its shots in the line's order, each with its number,
 * as the screens count them, and when it shows, in seconds of the cycle in the loop `cycle`: it `ends` as the
 * film leaves it, which is up to a second later than its own `seconds` say. `hidden` is one
 * that a later shot covers whole. `gaps` are the stretches no shot shows, which the film skips. `made` says
 * the tour is still the one made from the motion, and `hides` which parts the whole tour hides.
 */
export const CameraLine = z.object({
  format: z.literal(1),
  /** Left out for a tour nobody named, when the page didn't say what it calls it. */
  name: TourName.optional(),
  made: z.boolean(),
  /** How long the cycle is, in seconds. */
  cycle: z.number().positive(),
  shots: z.array(TourShot.omit({ at: true }).extend({ number: z.number().int().min(1), cycle: z.number().int().min(1), starts: z.number(), ends: z.number(), hidden: z.literal(true).optional(), shown: ShotEnds.optional() })),
  gaps: z.array(z.object({ cycle: z.number().int().min(1), from: z.number(), to: z.number() })),
  hides: HiddenParts.optional(),
});
export type CameraLine = z.infer<typeof CameraLine>;

/**
 * What Kinora sets on one shot of the tour: only the fields it names, and null takes one away. `start` is
 * the second of the cycle at which the camera is there, in the loop `cycle`, counted from 1. A shot of a
 * step is there half a second before that step, unless `start` says otherwise. A new shot has its `title`,
 * its `seconds`, and a `start` or a `step` at least.
 */
export const ShotEdit = z
  .object({
    ...ShotFields.shape,
    words: ShotFields.shape.words.unwrap().nullable(),
    parts: ShotFields.shape.parts.unwrap().nullable(),
    step: ShotFields.shape.step.unwrap().nullable(),
    camera: OwnCamera.nullable(),
    seeThrough: ShotSeeThrough.nullable(),
    hides: HiddenParts.nullable(),
    shows: HiddenParts.nullable(),
    seconds: z.number().min(SHOT_SECONDS.least).max(SHOT_SECONDS.most),
    start: z.number().min(0),
    cycle: z.number().int().min(1),
  })
  .partial();
export type ShotEdit = z.infer<typeof ShotEdit>;

/** The walk of a shot whose camera walks, or undefined. */
export const walkOf = ({ camera }: Pick<TourShot, "camera">): ShotWalk | undefined => (camera && "points" in camera ? camera : undefined);
/** The camera a shot sets itself, from one view to another, or undefined for one that walks or has none. */
export const dollyOf = ({ camera }: Pick<TourShot, "camera">): ShotCamera | undefined => (camera && "start" in camera ? camera : undefined);

/**
 * A showcase tour of the module, as the builder keeps it: an id that stays when it is renamed or moved, its
 * name, how it shows its words, and its shots in order. Without `shots`, the tour is made from the motion
 * each time it plays. With an empty list it has none yet. `hides` are the parts its film hides in every
 * shot that doesn't show them again: a part hidden here never leaves the motion, only the picture.
 */
const TourOfFirst = z.object({
  id: TourId,
  /** Absent for the tour a module starts with, until someone names it. */
  name: TourName.optional(),
  look: TourLook.optional(),
  shots: z.array(TourShot).max(SHOTS_MAX).optional(),
  hides: HiddenParts.optional(),
});
/** A tour of any of the module's cycles: its shots follow the steps of that one. Without `cycle` it is the one a module starts with. */
export const Tour = TourOfFirst.extend({ cycle: CycleId.optional() });
export type Tour = z.infer<typeof Tour>;

const noTwins = (tours: readonly { id: string }[]) => new Set(tours.map((tour) => tour.id)).size === tours.length;
const TWINS = "Two tours have the same id.";
const ToursOfFirst = z.array(TourOfFirst).min(1).max(TOURS_MAX).refine(noTwins, TWINS);
/** The module's tours, in the builder's order, of all cycles together. The first of a cycle is its main one, which plays wherever nobody picked one. */
export const Tours = z
  .array(Tour)
  .min(1)
  .max(TOURS_MAX * CYCLES_MAX)
  .refine(noTwins, TWINS);
export type Tours = z.infer<typeof Tours>;

/** The id of the tour a module starts with. The one tour of a look.json or a chat from before there were several has it too. */
export const FIRST_TOUR = "showcase";

/** What `suggest_tour` takes: the shots of a tour, in order, two at least. A new tour hides nothing in every shot, so none of them shows a part again. */
export const SuggestedTour = z.array(ShotFields.omit({ shows: true })).min(2).max(TOUR_SHOTS_MAX);
export type SuggestedTour = z.infer<typeof SuggestedTour>;

/**
 * How a belt or moving group shows its motion arrow: `always`, a group's even on a short move;
 * `stops`, a belt's chevrons that flow only while it runs in the cycle, for a belt that stops between
 * runs; or `never`. A belt or group not named here shows it as the rule says: every belt's chevrons
 * flowing all the time, and each long slide or turn.
 */
export const ArrowShow = z.enum(["always", "stops", "never"]);
export type ArrowShow = z.infer<typeof ArrowShow>;

/** The builder's arrow choices, by belt or group id. */
export const ArrowChoices = z.record(z.string().min(1), ArrowShow);
export type ArrowChoices = z.infer<typeof ArrowChoices>;

/** A look.json as it was while a module had one tour: that one is the first of its `tours`. */
function severalTours(file: unknown): unknown {
  if (typeof file !== "object" || file === null || !("tour" in file) || "tours" in file) return file;
  const { tour, ...look } = file;
  return { ...look, tours: [{ id: FIRST_TOUR, ...(tour as object) }] };
}

/**
 * <workspace>/modules/<module>/look.json: how the module is shown. Written only by its builder.
 * Everything in it is a choice someone made; what is absent is worked out, so a module without
 * the file shows fine.
 */
const lookFile = <F extends number, T extends z.ZodType>(format: F, tours: T) => z.object({
  format: z.literal(format),
  /** The light the builder chose. Absent, or a setting absent in it: `litBy` fills it in. */
  light: Light.optional(),
  /** The quality the builder chose. Absent, or a setting absent in it: `gradedBy` fills it in. */
  quality: Quality.optional(),
  /** The background the builder chose. Absent, or a setting absent in it: `backedBy` fills it in. */
  background: Background.optional(),
  /** The visual style the builder chose. Absent: shaded. */
  style: Style.optional(),
  /** The materials the builder chose. Absent, or a part absent in it: its CAD colour decides. */
  materials: Materials.optional(),
  /** The builder's answers about fasteners. Absent, or a part absent in it: what Kinemate found decides. */
  fasteners: FastenerMarks.optional(),
  /** The views the builder saved, for everyone. Absent: none. */
  views: SavedViews.optional(),
  /** Which belts and groups show their motion arrow, for everyone. Absent, or a belt or group absent in it: the rule decides. */
  arrows: ArrowChoices.optional(),
  /** The showcase tours, for everyone. Absent: one made from the motion, in the cinema look. */
  tours: tours.optional(),
});
const LookOfFirst = lookFile(1, ToursOfFirst);
const LookOfAll = lookFile(2, Tours);
/** look.json with tours for no other cycle than the one a module starts with: that is how Kinemate 0.1.0 knows it. */
export const FirstLookFile = z.preprocess(severalTours, LookOfFirst);
export const LookFile = z.preprocess(severalTours, z.discriminatedUnion("format", [LookOfFirst, LookOfAll]));
/** A look of either format. `asLookFile` gives it the right one before it is saved. */
export type LookFile = Omit<z.infer<typeof LookOfAll>, "format"> & { format: 1 | 2 };

/** `look` in the lowest format that holds it: 2 only while another cycle than the one a module starts with has tours of its own. */
export const asLookFile = (look: LookFile): LookFile => ({ ...look, format: look.tours?.some(({ cycle }) => cycle !== undefined && cycle !== FIRST_CYCLE) ? 2 : 1 });

/** Whether a tour belongs to `cycle`. */
export const isOfCycle = (tour: Pick<Tour, "cycle">, cycle: string) => (tour.cycle ?? FIRST_CYCLE) === cycle;
/** What the tours of a cycle are while the builder kept none: one, made from the motion. Its id is the cycle's, so no two have the same. */
const UNTOUCHED: Tours = [{ id: FIRST_TOUR }];
const untouched = (cycle: string): Tours => (cycle === FIRST_CYCLE ? UNTOUCHED : [{ id: cycle, cycle }]);
/** The tours of one cycle in a look, one at least, its main one first. Without `cycle`, those of the one a module starts with. */
export const toursOf = (look: Pick<LookFile, "tours">, cycle: string = FIRST_CYCLE): Tours => {
  const own = look.tours?.filter((tour) => isOfCycle(tour, cycle));
  return own?.length ? own : untouched(cycle);
};
/** The tours of every one of `cycles`. */
export const allTours = (look: Pick<LookFile, "tours">, cycles: readonly string[]): Tours => cycles.flatMap((cycle) => toursOf(look, cycle));
/** `tours` as look.json keeps them: those of `cycles` alone, and nothing for a cycle that has only the one it starts with, as it was. */
export function keptTours(tours: Tours, cycles: readonly string[]): Tours | undefined {
  const kept = cycles.flatMap((cycle) => {
    const own = tours.filter((tour) => isOfCycle(tour, cycle)).map(({ cycle: _, ...tour }): Tour => (cycle === FIRST_CYCLE ? tour : { ...tour, cycle }));
    return sameTours(own, untouched(cycle)) ? [] : own;
  });
  return kept.length > 0 ? kept : undefined;
}
const sameTours = (tours: Tours, [first]: Tours) => tours.length === 1 && tours[0]!.id === first!.id && Object.entries(tours[0]!).every(([field, value]) => value === undefined || field === "id" || field === "cycle");
