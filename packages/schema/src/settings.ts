import { z } from "zod";
import { Profile } from "./person.ts";

export const Theme = z.enum(["light", "dark", "system"]);
export type Theme = z.infer<typeof Theme>;

export const Provider = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("claude-code") }),
  z.object({ kind: z.literal("api-key") }),
]);
export type Provider = z.infer<typeof Provider>;

/** One workspace on the recent list. The id lets `/workspaces/[id]` find its folder. */
export const RecentWorkspace = z.object({ id: z.uuid(), path: z.string(), lastOpenedAt: z.iso.datetime() });
export type RecentWorkspace = z.infer<typeof RecentWorkspace>;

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

export const AppSettings = z.object({
  format: z.literal(1),
  provider: Provider.nullable(),
  defaultFolder: z.string().nullable(),
  theme: Theme,
  recentWorkspaces: z.array(RecentWorkspace),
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
  // The Display card's switches. Older files leave them out.
  /** Frosted menus and cards over the 3D view. Off makes them solid, lighter for a slow computer. */
  seeThrough: z.boolean().default(true),
  floorGrid: z.boolean().default(true),
  counters: Counters.default(NO_COUNTERS),
});
export type AppSettings = z.infer<typeof AppSettings>;

export const DEFAULT_SETTINGS: AppSettings = {
  format: 1,
  provider: null,
  defaultFolder: null,
  theme: "system",
  recentWorkspaces: [],
  welcomed: false,
  skills: [],
  spendingLimitUsd: 2,
  spendingLimitOn: true,
  seeThrough: true,
  floorGrid: true,
  counters: NO_COUNTERS,
};

/**
 * The settings a screen may change. Only the fields sent: the defaults are taken off, so a change
 * to one field never puts another back to its default.
 */
export const SettingsChange = z
  .object({
    theme: AppSettings.shape.theme,
    defaultFolder: AppSettings.shape.defaultFolder,
    profile: AppSettings.shape.profile,
    spendingLimitUsd: AppSettings.shape.spendingLimitUsd.unwrap(),
    spendingLimitOn: AppSettings.shape.spendingLimitOn.unwrap(),
    seeThrough: AppSettings.shape.seeThrough.unwrap(),
    floorGrid: AppSettings.shape.floorGrid.unwrap(),
    counters: AppSettings.shape.counters.unwrap(),
  })
  .partial();
export type SettingsChange = z.infer<typeof SettingsChange>;
