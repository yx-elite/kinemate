import { z } from "zod";

/** Which axis of a module's own drawing points up. Every workspace has Z up, so a "y" module is turned once, at its root. */
export const Up = z.enum(["y", "z"]);
export type Up = z.infer<typeof Up>;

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
  sunStrength: 1.3,
  sunColour: "#ffffff",
  shadowSoftness: 4,
  reflections: 1,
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
 * studios are a stage with one soft pool of light. "scene" is the photo of the room that lights
 * the machine. "colour" is a colour of your own.
 */
export const Backdrop = z.enum(["page", "studio", "studio-grey", "studio-dark", "mist", "dawn", "mint", "sky", "scene", "colour"]);
export type Backdrop = z.infer<typeof Backdrop>;

/**
 * The background behind the machine. Every field is a choice someone made; what is absent comes
 * from `BACKGROUND_DEFAULTS`. The colour is kept while another backdrop shows, so "colour" comes
 * back as you left it.
 */
export const Background = z.object({ backdrop: Backdrop, colour: Colour }).partial();
export type Background = z.infer<typeof Background>;

/** The background of a module nobody has changed. */
export const BACKGROUND_DEFAULTS = { backdrop: "page", colour: "#dfe3ea" } as const satisfies Background;

/** The background as it shows: the choices, then the defaults. */
export const backedBy = (background: Background = {}): Required<Background> => ({ ...BACKGROUND_DEFAULTS, ...background });

/**
 * <workspace>/modules/<module>/look.json: how the module is shown. Written only by its builder.
 * Everything in it is a choice someone made; what is absent is worked out, so a module without
 * the file shows fine.
 */
export const LookFile = z.object({
  format: z.literal(1),
  /** The up axis the builder chose. Absent until then: `guessUp` decides. */
  up: Up.optional(),
  /** The light the builder chose. Absent, or a setting absent in it: `litBy` fills it in. */
  light: Light.optional(),
  /** The quality the builder chose. Absent, or a setting absent in it: `gradedBy` fills it in. */
  quality: Quality.optional(),
  /** The background the builder chose. Absent, or a setting absent in it: `backedBy` fills it in. */
  background: Background.optional(),
});
export type LookFile = z.infer<typeof LookFile>;

/** Design programs that draw with Y up unless told otherwise. The others draw with Z up. */
const Y_UP_PROGRAMS = /inventor|solidworks|creo|pro\/?engineer/i;

/**
 * The up axis a STEP file most likely has. The file itself never says, so this goes by the design
 * program named in its header, and by Z, the workspace's own up, when it names none.
 */
export function guessUp(program: string | undefined): Up {
  return program && Y_UP_PROGRAMS.test(program) ? "y" : "z";
}

/** The up axis a revision is shown with: the builder's choice, or else the guess from its design program. */
export const upOf = (look: Pick<LookFile, "up">, revision: { program?: string }): Up => look.up ?? guessUp(revision.program);
