import { z } from "zod";
import { RunModel } from "./ai-run.ts";
import { Suppliers } from "./make-state.ts";
import { Profile } from "./person.ts";
import { ProviderKind } from "./provider.ts";
import { ShareChoices, USUAL_SHARE, USUAL_VIDEO, VideoChoices } from "./share.ts";

export const Theme = z.enum(["light", "dark", "system"]);
export type Theme = z.infer<typeof Theme>;

export const Provider = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("claude-code") }),
  z.object({ kind: z.literal("api-key") }),
  z.object({ kind: z.literal("antigravity") }),
  z.object({ kind: z.literal("gemini-cli") }),
  z.object({ kind: z.literal("opencode") }),
  z.object({ kind: z.literal("codex") }),
]);
export type Provider = z.infer<typeof Provider>;

/**
 * One workspace on the recent list. The id lets `/workspaces/[id]` find its folder. It is the one in the folder's
 * workspace.json, but for a copy of a workspace on the list: that one has an id of its own on this computer, and
 * `copyOf` is the one in its workspace.json.
 */
export const RecentWorkspace = z.object({ id: z.uuid(), path: z.string(), lastOpenedAt: z.iso.datetime(), copyOf: z.uuid().optional() });
export type RecentWorkspace = z.infer<typeof RecentWorkspace>;

/** One module you opened on this computer, and when. */
export const RecentModule = z.object({ workspaceId: z.uuid(), moduleId: z.string(), lastOpenedAt: z.iso.datetime() });
export type RecentModule = z.infer<typeof RecentModule>;

/** Your own settings, in settings.json. Never inside a workspace. */
/**
 * A hint you saved to ask Kinora again: type / in the chat's bar and pick it by its name. Kept on
 * this computer, for every workspace.
 */
export const Skill = z.object({
  /** Short words joined by dashes, such as "belts-on-top". */
  name: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(40),
  hint: z.string().min(1).max(2000),
  savedAt: z.iso.datetime(),
});
export type Skill = z.infer<typeof Skill>;

/** Which counters show over the 3D view. */
export const Counters = z.object({ fps: z.boolean(), draws: z.boolean(), triangles: z.boolean() });
export type Counters = z.infer<typeof Counters>;
export const NO_COUNTERS: Counters = { fps: false, draws: false, triangles: false };

/** The two speech services on the internet. Every other speech model id is one in the catalog, on this computer. */
export const CLOUD_SPEECH = ["openai", "compatible"] as const;
export type CloudSpeech = (typeof CLOUD_SPEECH)[number];

/** A word the speech model should know, such as a part name, and what it wrote instead, if anything. */
export const VoiceWord = z.object({
  word: z.string().trim().min(1).max(60),
  /** What the model writes instead, such as "pneumatic" for "pneumatik". It is changed to `word` after. */
  heard: z.string().trim().min(1).max(60).optional(),
});
export type VoiceWord = z.infer<typeof VoiceWord>;

/** An OpenAI-compatible speech service, such as one you run yourself. Its key, if any, is in the keychain. */
export const SpeechService = z.object({
  /** Such as https://api.groq.com/openai/v1. Kinemate adds /audio/transcriptions. */
  baseUrl: z.string().max(500),
  model: z.string().trim().min(1).max(100),
});
export type SpeechService = z.infer<typeof SpeechService>;
/** Whether a key saved for the service at `before` may go to `now` too: only to the same server, over the same kind of link. */
export const sharesKey = (before: string, now: string) => URL.canParse(before) && URL.canParse(now) && new URL(before).origin === new URL(now).origin;

/** The shape of a group of settings in the file. Each field a file leaves out takes its default, so a file saved before a field was added still reads. */
const withDefaults = <F extends Record<string, z.ZodType>>(fields: F, defaults: z.infer<z.ZodObject<F>>) =>
  z.object(Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.default((defaults as Record<string, unknown>)[key])])) as { [K in keyof F]: z.ZodDefault<F[K]> });

/** Talking to Kinora instead of typing: Settings › Voice. */
const voiceFields = {
  on: z.boolean(),
  /** A speech model id from the catalog, or one of `CLOUD_SPEECH`. None until one is downloaded or set up. */
  model: z.string().max(60).nullable(),
  /** Auto: a short tap starts and stops, holding talks while held. Hold: only while held. Toggle: tap to start, tap to stop. */
  mode: z.enum(["auto", "hold", "toggle"]),
  /** "auto", or a language code such as "en". */
  language: z.string().max(10),
  /** The browser's id of the microphone, or null for the system's default. */
  microphone: z.string().max(200).nullable(),
  /** Recording stops after this many seconds of quiet. Null never stops. */
  stopAfterSilence: z.number().int().positive().max(600).nullable(),
  /** Drops um, uh and the like. */
  removeFillers: z.boolean(),
  vocabulary: z.array(VoiceWord).max(200),
  /** Adds the workspace's and module's names to the words the model should know. */
  namesAsHint: z.boolean(),
  /** The OpenAI-compatible service, once set up. */
  service: SpeechService.nullable(),
};
type VoiceFields = typeof voiceFields;
export type VoiceSettings = z.infer<z.ZodObject<VoiceFields>>;
export const DEFAULT_VOICE: VoiceSettings = {
  on: true,
  model: null,
  mode: "auto",
  language: "auto",
  microphone: null,
  stopAfterSilence: 30,
  removeFillers: true,
  vocabulary: [],
  namesAsHint: true,
  service: null,
};
export const VoiceSettings = withDefaults(voiceFields, DEFAULT_VOICE);
/** Some voice settings to change. The fields left out stay as they are: none take a default. */
export const VoiceChange = z.object(voiceFields).partial();
export type VoiceChange = z.infer<typeof VoiceChange>;

/** How big the motion arrows are drawn: smaller or bigger than they fit by themselves. */
export const ArrowSize = z.enum(["small", "medium", "large"]);
export type ArrowSize = z.infer<typeof ArrowSize>;

/** A panel beside the 3D view: the parts tree, the details of what you chose (a step, a part or the look), and the chat. */
export const PanelId = z.enum(["parts", "details", "chat"]);
export type PanelId = z.infer<typeof PanelId>;
/** One side of the stage, top to bottom: one stack, or two that split it. The panels of one stack share its place as tabs. */
const PanelSide = z.array(z.array(PanelId).min(1)).max(2);
/** Where each panel stands: in a stack on the left or right side, or floating over the 3D view. Every panel stands in one place. */
export const PanelPlaces = z
  .object({ left: PanelSide, right: PanelSide, float: z.array(PanelId) })
  .refine(({ left, right, float }) => [...left.flat(), ...right.flat(), ...float].toSorted().join() === [...PanelId.options].toSorted().join(), "Every panel stands in exactly one place.");
export type PanelPlaces = z.infer<typeof PanelPlaces>;
/** The ready-made places Settings offers: the parts on the left and the rest on the right, all floating, or all on the right. */
export const PANEL_LAYOUTS = {
  sides: { left: [["parts"]], right: [["details", "chat"]], float: [] },
  float: { left: [], right: [], float: ["parts", "details", "chat"] },
  right: { left: [], right: [["parts", "details", "chat"]], float: [] },
} as const satisfies Record<string, Readonly<{ left: readonly (readonly PanelId[])[]; right: readonly (readonly PanelId[])[]; float: readonly PanelId[] }>>;
const USUAL_PANELS: PanelPlaces = { left: [["parts"]], right: [["details", "chat"]], float: [] };

/** How big the words of the panels beside the 3D view are. */
export const TextSize = z.enum(["small", "larger"]);
export type TextSize = z.infer<typeof TextSize>;

/** The steps of the guide, in order. `update` is only there with a sample, which has a newer STEP file waiting. */
export const GUIDE_STEPS = ["look", "motion", "play", "time", "update", "share"] as const;
/** Short lessons after them, which you pick in any order. They stand in the order of the work: the model, its motion, its look, and what you hand on. */
export const GUIDE_LESSONS = ["section", "ask", "hand", "style", "tour", "video", "version"] as const;
export const GuideStep = z.enum([...GUIDE_STEPS, ...GUIDE_LESSONS]);
export type GuideStep = z.infer<typeof GuideStep>;
/** The guide that shows you round Kinemate: the module it goes on with, and how far you are. */
export const Guide = z.object({
  workspaceId: z.uuid(),
  moduleId: z.string().min(1).max(300),
  /** The sample the module was made from. Left out for a machine of your own. */
  sample: z.string().max(60).optional(),
  done: z.array(GuideStep),
  /** The step or lesson you picked in the list. Without one the guide goes on with the first step not done. */
  now: GuideStep.optional(),
  /** You closed it. It stays closed until you start it again. */
  hidden: z.boolean(),
});
export type Guide = z.infer<typeof Guide>;

export const AppSettings = z.object({
  format: z.literal(1),
  provider: Provider.nullable(),
  defaultFolder: z.string().nullable(),
  theme: Theme,
  /** The language of the app, such as "zh-CN", or "auto" for the computer's. One this Kinemate doesn't speak counts as "auto". Older files leave it out. */
  language: z.string().max(35).default("auto"),
  recentWorkspaces: z.array(RecentWorkspace),
  /** The modules you opened, newest first. Older files leave it out. */
  recentModules: z.array(RecentModule).default([]),
  /** The workspaces and modules you pinned (`pinOf`): they stand first in every list. Older files leave it out. */
  pinned: z.array(z.string().max(300)).max(500).default([]),
  /** True once you chose how to talk to the AI, or chose "Set up later". Older files leave it out. */
  welcomed: z.boolean().default(false),
  /** How teammates see you. Older files leave it out. */
  profile: Profile.optional(),
  /** The hints you saved to ask again. Older files leave it out. */
  skills: z.array(Skill).default([]),
  /** With an API key, an AI run stops here, in US dollars. Older files leave it out. */
  spendingLimitUsd: z.number().positive().max(100).default(2),
  /** Whether runs with an API key stop at `spendingLimitUsd`. A Claude plan has its own limits instead. */
  spendingLimitOn: z.boolean().default(true),
  /** The model Kinora runs on, for each way to the AI you picked one for. Another way keeps its own. Older files leave it out. */
  models: z.partialRecord(ProviderKind, RunModel).default({}),
  /** Kinora's changes to the saved motion wait for your Accept or Reject. Off, they go in at once, each with Undo. Older files leave it out. */
  askBeforeChange: z.boolean().default(true),
  // The Display card's switches. Older files leave them out.
  /** Frosted menus and cards over the 3D view. Off makes them solid, lighter for a slow computer. */
  seeThrough: z.boolean().default(true),
  floorGrid: z.boolean().default(true),
  counters: Counters.default(NO_COUNTERS),
  /** Which way the cycle's belts and long moves go, as blue arrows on the Motion page. */
  motionArrows: z.boolean().default(true),
  /** How big the motion arrows are drawn. */
  arrowSize: ArrowSize.default("medium"),
  /** The names of the cycle's belts, slides, turns and stations, as tags on the Motion page. */
  motionLabels: z.boolean().default(false),
  /** Where the panels beside the 3D view stand. Older files leave it out. */
  panels: PanelPlaces.default(USUAL_PANELS),
  /** How big the words of those panels are. Older files leave it out. */
  textSize: TextSize.default("small"),
  /** What you last chose in the Share window. Older files leave it out. */
  share: withDefaults(ShareChoices.shape, USUAL_SHARE).default(USUAL_SHARE),
  /** What you last chose for a video there. Older files leave it out. */
  video: withDefaults(VideoChoices.shape, USUAL_VIDEO).default(USUAL_VIDEO),
  /** The guide you follow now or followed last. Older files leave it out. */
  guide: Guide.nullable().default(null),
  /** Whose bought parts Kinora takes, by kind, for the next machine she designs. Older files leave it out. */
  suppliers: Suppliers.default({}),
  /** Voice input. Older files leave it out. */
  voice: VoiceSettings.default(DEFAULT_VOICE),
});
export type AppSettings = z.infer<typeof AppSettings>;

/** The settings of a computer that saved none yet: those with no default of their own above, and the defaults of the rest. */
export const DEFAULT_SETTINGS = AppSettings.parse({ format: 1, provider: null, defaultFolder: null, theme: "system", recentWorkspaces: [] });

/**
 * The settings a screen may change. Only the fields sent: the defaults are taken off, so a change
 * to one field never puts another back to its default.
 */
export const SettingsChange = z
  .object({
    theme: AppSettings.shape.theme,
    language: AppSettings.shape.language.unwrap(),
    defaultFolder: AppSettings.shape.defaultFolder,
    profile: AppSettings.shape.profile,
    /** Pins a workspace or a module (`pinOf`), or takes the pin off. One at a time, so two windows never undo each other's. */
    pin: z.object({ id: z.string().max(300), on: z.boolean() }),
    spendingLimitUsd: AppSettings.shape.spendingLimitUsd.unwrap(),
    spendingLimitOn: AppSettings.shape.spendingLimitOn.unwrap(),
    models: AppSettings.shape.models.unwrap(),
    askBeforeChange: AppSettings.shape.askBeforeChange.unwrap(),
    seeThrough: AppSettings.shape.seeThrough.unwrap(),
    floorGrid: AppSettings.shape.floorGrid.unwrap(),
    counters: AppSettings.shape.counters.unwrap(),
    motionArrows: AppSettings.shape.motionArrows.unwrap(),
    arrowSize: AppSettings.shape.arrowSize.unwrap(),
    motionLabels: AppSettings.shape.motionLabels.unwrap(),
    panels: PanelPlaces,
    textSize: TextSize,
    share: ShareChoices,
    video: VideoChoices,
    guide: AppSettings.shape.guide.unwrap(),
    suppliers: AppSettings.shape.suppliers.unwrap(),
    voice: AppSettings.shape.voice.unwrap(),
  })
  .partial();
export type SettingsChange = z.infer<typeof SettingsChange>;
