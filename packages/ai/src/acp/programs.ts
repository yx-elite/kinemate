import path from "node:path";
import type { Fix, PlanUsage } from "@kinemate/schema";
import type { Capabilities } from "../adapter.ts";
import { commonFolders } from "../search.ts";
import type { Secret } from "../keychain.ts";
import { TOOLBOX, TOOLBOX_TOOLS } from "../tools.ts";
import { readAntigravityPlan } from "./plan-usage.ts";

/** The ways of talking to the AI that start a program speaking the Agent Client Protocol (ACP). */
export type AcpKind = "antigravity" | "gemini-cli" | "opencode";

/**
 * How Kinora's instructions reach the program. `session-meta`: in `_meta` of `session/new`, under
 * the path the program advertises in `initialize` (`agentCapabilities._meta`); a program that
 * doesn't advertise it refuses the run, so Kinora never runs without them. `folder-file`: a file
 * the program reads from the folder it works in, written there before every start.
 */
export type Instructions = { via: "session-meta"; path: readonly string[] } | { via: "folder-file"; file: string };

/** Where a program puts things on this computer, for `findAcpProgram`. */
export type InstallFolders = { home: string; env: NodeJS.ProcessEnv; platform: NodeJS.Platform };

/**
 * One ACP program, as data: how to find, start and talk to it. The adapter (`acpAdapter`) is the
 * same for all of them; only this differs.
 */
export type AcpProgram = {
  kind: AcpKind;
  /** Its name on screen, such as "Antigravity". */
  name: string;
  /** The command, as installed, such as "agy". */
  command: string;
  /** What starts its ACP server over standard input and output. */
  args: readonly string[];
  /** What prints its version. The first "1.2.3" in what it prints is the version. */
  versionArgs: readonly string[];
  /** What it gets in its environment, on top of yours. */
  env: Readonly<Record<string, string>>;
  /** The oldest version Kinemate works with. */
  minimumVersion?: string;
  instructions: Instructions;
  /**
   * Settings the program reads from the folder it works in, written there before every start, as a
   * path inside that folder and the settings, such as Gemini CLI's `.gemini/settings.json`.
   */
  folderSettings?: { file: readonly string[]; settings: Readonly<Record<string, unknown>> };
  /**
   * How a chat's next turn goes on from its session, when the program offers both. `resume` goes on
   * quietly; `load` first plays the whole chat back, which Kinemate doesn't show.
   */
  resumeWith: "resume" | "load";
  /** What else goes in `_meta` of `session/new` and of going on from a session. */
  sessionMeta?: Readonly<Record<string, unknown>>;
  /**
   * How it names the tool box's tools: each a text in front of the tool's own name, such as
   * "mcp_kinemate_". An empty text means the bare name.
   */
  toolboxPrefixes: readonly string[];
  /** Its own tools that only look things up on the web, and the names Kinemate gives them (`WEB_TOOLS`). */
  webTools: Readonly<Record<string, "web_search" | "web_fetch">>;
  /** A text the program writes as a whole message to say a turn failed, such as agy's "⚠ …". */
  notice?: RegExp;
  /** Words that say the account's or the model's quota ran out, in a notice or an error. */
  quotaWords?: RegExp;
  /** A line it prints instead of ACP when no one is signed in, such as a Google sign-in address. */
  signedOutLine?: RegExp;
  /**
   * Its usage passes on Gemini's own counts: the input tokens hold the cache reads, and the thinking
   * is in neither the output nor the total.
   */
  geminiCounts?: boolean;
  /**
   * A saved API key it takes, by keychain name, and the environment name it reads it from. With
   * `ownFolder`, a run with the key also gets a settings folder of its own, inside the folder it works
   * in: the arguments that point the program at it, and a settings file written there. `settings` go
   * into its `folderSettings` with the key.
   */
  apiKey?: {
    secret: Secret;
    env: string;
    ownFolder?: { args: (folder: string) => string[]; file: readonly string[]; settings: Readonly<Record<string, unknown>> };
    settings?: Readonly<Record<string, unknown>>;
  };
  /** What to do when it is missing, too old, or no one is signed in. */
  fixes: { install: Fix; update: Fix; signIn: Fix };
  /** What deletes one of its sessions once its chat is deleted, when it can. */
  forgetArgs?: (session: string) => string[];
  /** Folders its installers use, searched after your search path. */
  installFolders(computer: InstallFolders): string[];
  /** Reads the plan's limits without asking the AI anything, when it can: with `capabilities.planLimit`. */
  readPlan?: (program: string, env: Record<string, string | undefined>) => Promise<PlanUsage | null>;
  capabilities: Capabilities;
};

/** The tool box's name as an MCP server. Every program here takes it as it is: it is short and plain. */
export const SERVER_NAME = TOOLBOX;

/** Words in agy's and Google's errors that say the quota ran out. Disk quotas are not usage limits. */
const GOOGLE_QUOTA =
  /(?:individual|third-party|weekly) quota reached|exhausted your (?:quota|capacity) on this model|RESOURCE_EXHAUSTED|exceeded your current quota|quota exceeded for|(?:(?:5-hour|weekly) (?:third-party )?|(?:usage|quota) )limit reached|prepaid balance is insufficient/i;

/** The same, and the words of the other model services OpenCode passes errors on from. */
const ANY_QUOTA = new RegExp(`${GOOGLE_QUOTA.source}|insufficient_quota|credit balance is too low`, "i");

/**
 * Antigravity's command-line program, `agy acp`. It keeps Kinora's instructions with the session,
 * says which model it used only by the model you chose, and asks before every tool box tool.
 */
export const ANTIGRAVITY: AcpProgram = {
  kind: "antigravity",
  name: "Antigravity",
  command: "agy",
  args: ["acp"],
  versionArgs: ["--version"],
  // An update in the middle of a run would end it.
  env: { AGY_CLI_DISABLE_AUTO_UPDATE: "true" },
  minimumVersion: "1.5.5",
  instructions: { via: "session-meta", path: ["antigravity", "systemPrompt", "append"] },
  resumeWith: "resume",
  // agy 1.5.26 and newer start these servers with the session, so the tool box is there for the first step.
  sessionMeta: { antigravity: { eagerMcpServers: [SERVER_NAME] } },
  toolboxPrefixes: [`mcp_${SERVER_NAME}_`],
  webTools: { search_web: "web_search", read_url_content: "web_fetch" },
  notice: /^\s*⚠\s*/,
  quotaWords: GOOGLE_QUOTA,
  fixes: {
    install: { label: "Install Antigravity", href: "https://antigravity.google/download" },
    update: { label: "Open a terminal and run", command: "agy update" },
    signIn: { label: "Open a terminal and run", command: "agy acp --login" },
  },
  forgetArgs: (session) => ["conversations", "clean", "--yes", session],
  installFolders: (computer) => [
    ...(computer.platform === "win32" ? [path.join(computer.env.LOCALAPPDATA ?? path.join(computer.home, "AppData", "Local"), "agy", "bin")] : [path.join(computer.home, ".gemini", "bin")]),
    ...commonFolders(computer),
  ],
  readPlan: (program, env) => readAntigravityPlan(program, env),
  // agy uses a Gemini key only when its settings say `"modelProvider": "gemini"`. Your own settings
  // are left alone: with a key it runs on a Gemini folder of its own (`--gemini-dir`), which also
  // keeps your MCP servers, plugins and sign-in out of the run.
  apiKey: { secret: "antigravity-api-key", env: "GEMINI_API_KEY", ownFolder: { args: (folder) => ["--gemini-dir", folder], file: ["antigravity-cli", "settings.json"], settings: { modelProvider: "gemini" } } },
  capabilities: { permissionPrompts: true, planLimit: true, resume: true, webSearch: true, exactCost: false, paysPerRun: false },
};

/**
 * Kinora's tools on Gemini CLI: its two web tools and the tool box's, each by its whole name. A
 * pattern such as `mcp_kinemate_*` lets a tool be offered, but Gemini CLI 0.74 doesn't match it when
 * the tool is called, and then refuses the call.
 */
const GEMINI_TOOLS = ["google_web_search", "web_fetch", ...TOOLBOX_TOOLS.map((tool) => `mcp_${SERVER_NAME}_${tool}`)];

/**
 * Gemini CLI's settings in the folder it works in, which come after yours. `tools.core` lists the only
 * tools it offers the model: its own file, search, shell, skill and agent tools are never there, not
 * even to read. It would let those it lists run without asking, so `tools.confirmationRequired`, which
 * comes before it, makes each ask Kinemate first. Your hooks run your own commands at its events: off too.
 * Tools your own command finds (`tools.discoveryCommand`) and runs (`tools.callCommand`) are offered
 * when your `tools.allowed` names them, so all three are emptied.
 */
const GEMINI_SETTINGS = {
  tools: { core: GEMINI_TOOLS, confirmationRequired: GEMINI_TOOLS, allowed: [], discoveryCommand: "", callCommand: "" },
  hooksConfig: { enabled: false },
};

/**
 * Gemini CLI, `gemini --acp`. It reads Kinora's instructions from a GEMINI.md in the folder it
 * works in, and only in a folder it trusts. Signed out, it prints a Google sign-in address and waits.
 * Of its own tools only the two web tools are there; its other MCP servers and its extensions are off.
 */
export const GEMINI_CLI: AcpProgram = {
  kind: "gemini-cli",
  name: "Gemini CLI",
  command: "gemini",
  // Default approval: it asks before each tool, and Kinemate answers. Only the tool box of all MCP
  // servers, and none of your extensions, which may bring servers and instructions of their own.
  args: ["--acp", "--approval-mode", "default", "--allowed-mcp-server-names", SERVER_NAME, "--extensions", "none"],
  versionArgs: ["--version"],
  // Signed out, it must not open a browser on its own; the folder it works in is Kinemate's own. In
  // restricted mode of yours it would skip the settings in that folder, and with them the lockdown.
  env: { NO_BROWSER: "true", GEMINI_CLI_TRUST_WORKSPACE: "true", GEMINI_RESTRICTED_MODE: "" },
  // Its lockdown is proven on this one (scripts/acp-lockdown-probe.ts); older ones also play the
  // whole chat back again after `session/load`.
  minimumVersion: "0.74.1",
  instructions: { via: "folder-file", file: "GEMINI.md" },
  folderSettings: { file: [".gemini", "settings.json"], settings: GEMINI_SETTINGS },
  resumeWith: "load",
  toolboxPrefixes: [`mcp_${SERVER_NAME}_`, `${SERVER_NAME}__`, ""],
  webTools: { google_web_search: "web_search", web_fetch: "web_fetch" },
  quotaWords: GOOGLE_QUOTA,
  signedOutLine: /accounts\.google\.com\/o\/oauth2/,
  geminiCounts: true,
  // Your own settings may choose a Google sign-in, which Gemini CLI would use before the key.
  apiKey: { secret: "gemini-api-key", env: "GEMINI_API_KEY", settings: { security: { auth: { selectedType: "gemini-api-key" } } } },
  fixes: {
    install: { label: "Install Gemini CLI", href: "https://github.com/google-gemini/gemini-cli#installation" },
    update: { label: "Open a terminal and run", command: "npm install -g @google/gemini-cli@latest" },
    signIn: { label: "Open a terminal, run gemini and sign in with", command: "/auth" },
  },
  installFolders: commonFolders,
  capabilities: { permissionPrompts: true, planLimit: false, resume: true, webSearch: true, exactCost: false, paysPerRun: false },
};

/**
 * OpenCode's permission rules for a run. OpenCode takes the last rule that matches a tool, and hides a
 * tool from the model when that rule denies it everywhere. So every tool is denied, and only the tool
 * box's tools and the two web tools are left: OpenCode asks Kinemate before each, and Kinemate lets it
 * run at once unless you chose Ask first. Its own file, search, shell, task, skill and code tools and
 * your own MCP servers are never offered.
 *
 * OpenCode merges these into your own settings, where a key you set yourself keeps its place: a "*" of
 * your own would stay first, and your rules after it would win. "**" matches every tool too, but no
 * one writes it, so it comes after yours.
 */
export const OPENCODE_RULES = { "*": "deny", "**": "deny", [`${SERVER_NAME}_*`]: "ask", websearch: "ask", webfetch: "ask" };

/**
 * OpenCode's settings for a run, on top of yours. Your providers, models and sign-ins stay, so a run
 * uses the model service you chose in OpenCode. The rules go on the whole program and on its default
 * agent too, because an agent's own rules come last.
 */
const OPENCODE_CONFIG = { permission: OPENCODE_RULES, default_agent: "build", agent: { build: { disable: false, mode: "primary", permission: OPENCODE_RULES } } };

/**
 * OpenCode, `opencode acp`. It reads Kinora's instructions from an AGENTS.md in the folder it works
 * in, and says what each run cost. Its own permission rules lock it down (`OPENCODE_RULES`).
 */
export const OPENCODE: AcpProgram = {
  kind: "opencode",
  name: "OpenCode",
  command: "opencode",
  args: ["acp"],
  versionArgs: ["--version"],
  env: {
    OPENCODE_CONFIG_CONTENT: JSON.stringify(OPENCODE_CONFIG),
    // Rules of yours from the environment would come after Kinemate's.
    OPENCODE_PERMISSION: "",
    // No plugins of yours, which run as code inside OpenCode with all its rights; no Claude Code
    // instructions or skills, and no skills from elsewhere.
    OPENCODE_PURE: "1",
    OPENCODE_DISABLE_CLAUDE_CODE: "1",
    OPENCODE_DISABLE_EXTERNAL_SKILLS: "1",
    // An update or a download in the middle of a run would slow it or end it.
    OPENCODE_DISABLE_AUTOUPDATE: "1",
    OPENCODE_DISABLE_LSP_DOWNLOAD: "1",
  },
  // Its lockdown is proven on this one (scripts/acp-lockdown-probe.ts).
  minimumVersion: "1.19.6",
  instructions: { via: "folder-file", file: "AGENTS.md" },
  resumeWith: "load",
  toolboxPrefixes: [`${SERVER_NAME}_`],
  webTools: { websearch: "web_search", webfetch: "web_fetch" },
  quotaWords: ANY_QUOTA,
  fixes: {
    install: { label: "Install OpenCode", href: "https://opencode.ai/docs/" },
    update: { label: "Open a terminal and run", command: "opencode upgrade" },
    signIn: { label: "Open a terminal and run", command: "opencode auth login" },
  },
  installFolders: (computer) => [path.join(computer.home, ".opencode", "bin"), ...commonFolders(computer)],
  capabilities: { permissionPrompts: true, planLimit: false, resume: true, webSearch: true, exactCost: true, paysPerRun: true },
};

export const ACP_PROGRAMS: Record<AcpKind, AcpProgram> = { antigravity: ANTIGRAVITY, "gemini-cli": GEMINI_CLI, opencode: OPENCODE };
