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
});
export type AppSettings = z.infer<typeof AppSettings>;

export const DEFAULT_SETTINGS: AppSettings = {
  format: 1,
  provider: null,
  defaultFolder: null,
  theme: "system",
  recentWorkspaces: [],
  welcomed: false,
};

/** The settings a screen may change. */
export const SettingsChange = AppSettings.pick({ theme: true, defaultFolder: true, profile: true }).partial();
export type SettingsChange = z.infer<typeof SettingsChange>;
