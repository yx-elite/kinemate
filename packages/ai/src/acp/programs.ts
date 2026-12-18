import path from "node:path";
import type { Fix, PlanUsage } from "@kinemate/schema";
import type { Capabilities } from "../adapter.ts";
import { commonFolders } from "../search.ts";
import type { Secret } from "../keychain.ts";
import { TOOLBOX } from "../tools.ts";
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
  /** A saved API key it takes, by keychain name, and the environment name it reads it from. */
  apiKey?: { secret: Secret; env: string };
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
  capabilities: { permissionPrompts: true, planLimit: true, resume: true, webSearch: true, exactCost: false, paysPerRun: false },
};

/**
 * Gemini CLI, `gemini --acp`. It reads Kinora's instructions from a GEMINI.md in the folder it
 * works in, and only in a folder it trusts. Signed out, it prints a Google sign-in address and waits.
 */
export const GEMINI_CLI: AcpProgram = {
  kind: "gemini-cli",
  name: "Gemini CLI",
  command: "gemini",
  // Default approval: it asks before each tool, and Kinemate answers.
  args: ["--acp", "--approval-mode", "default"],
  versionArgs: ["--version"],
  // Signed out, it must not open a browser on its own; the folder it works in is Kinemate's own.
  env: { NO_BROWSER: "true", GEMINI_CLI_TRUST_WORKSPACE: "true" },
  // Older ones play the whole chat back again after `session/load`.
  minimumVersion: "0.68.0",
  instructions: { via: "folder-file", file: "GEMINI.md" },
  resumeWith: "load",
  toolboxPrefixes: [`mcp_${SERVER_NAME}_`, `${SERVER_NAME}__`, ""],
  webTools: { google_web_search: "web_search", web_fetch: "web_fetch" },
  quotaWords: GOOGLE_QUOTA,
  signedOutLine: /accounts\.google\.com\/o\/oauth2/,
  apiKey: { secret: "gemini-api-key", env: "GEMINI_API_KEY" },
  fixes: {
    install: { label: "Install Gemini CLI", href: "https://github.com/google-gemini/gemini-cli#installation" },
    update: { label: "Open a terminal and run", command: "npm install -g @google/gemini-cli@latest" },
    signIn: { label: "Open a terminal, run gemini and sign in with", command: "/auth" },
  },
  installFolders: commonFolders,
  capabilities: { permissionPrompts: true, planLimit: false, resume: true, webSearch: true, exactCost: false, paysPerRun: false },
};

/**
 * OpenCode, `opencode acp`. It reads Kinora's instructions from an AGENTS.md in the folder it works
 * in, and says what each run cost. It runs the tool box's tools without asking, so Ask first can't work.
 */
export const OPENCODE: AcpProgram = {
  kind: "opencode",
  name: "OpenCode",
  command: "opencode",
  args: ["acp"],
  versionArgs: ["--version"],
  // Its own file and shell tools are refused before they are asked for.
  env: { OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission: { edit: "deny", bash: "deny" } }) },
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
  capabilities: { permissionPrompts: false, planLimit: false, resume: true, webSearch: true, exactCost: true, paysPerRun: true },
};

export const ACP_PROGRAMS: Record<AcpKind, AcpProgram> = { antigravity: ANTIGRAVITY, "gemini-cli": GEMINI_CLI, opencode: OPENCODE };
