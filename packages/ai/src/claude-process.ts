import { type ChildProcess, spawn } from "node:child_process";
import type { SpawnOptions } from "@anthropic-ai/claude-agent-sdk";

/**
 * Starts Claude Code for the Agent SDK the way Kinemate does, so Kinemate can stop it at once, with
 * every program it started, such as the tool box (`stopProgram`). Left to the SDK, a stop on
 * Windows waits 5 more seconds before the program is ended. Pass `spawn` as the SDK's
 * `spawnClaudeCodeProcess`; `child()` is the program once it runs.
 */
export function claudeProcess(onStderr: (text: string) => void) {
  let child: ChildProcess | undefined;
  return {
    child: () => child,
    spawn: ({ command, args, cwd, env }: SpawnOptions) => {
      // Its own process group on macOS and Linux, so `stopProgram` ends the tool box with it. A
      // cast, because Next.js makes NODE_ENV a required name in every environment's type.
      const options = { cwd, env: env as NodeJS.ProcessEnv, stdio: "pipe", detached: process.platform !== "win32", windowsHide: true } as const;
      const claude = spawn(command, args, options);
      claude.stderr.on("data", (text: Buffer) => onStderr(text.toString()));
      child = claude;
      return claude;
    },
  };
}
