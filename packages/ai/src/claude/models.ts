import { type AiModel, AiModels, RunEffort } from "@kinemate/schema";
import type { ClaudeKind } from "./kind.ts";
import { askQuietly } from "./quiet-session.ts";

/**
 * The models your Claude Code offers, as its own model menu lists them, each with the efforts it
 * takes. Claude Code sends its list when it starts, before any message, so this costs nothing. A
 * name such as "opus" becomes the model it stands for, and "Default" is left out, because its model
 * is listed too.
 */
export function listModels(program: string, mode: ClaudeKind, apiKey?: string): Promise<AiModel[]> {
  return askQuietly(program, mode, apiKey, async (session) => {
    const listed = new Map<string, AiModel>();
    for (const row of await session.supportedModels()) {
      const id = row.resolvedModel ?? row.value;
      if (row.value === "default" || listed.has(id)) continue;
      const efforts = (row.supportedEffortLevels ?? []).flatMap((effort) => RunEffort.safeParse(effort).data ?? []);
      listed.set(id, { id, name: row.displayName, about: row.description, efforts });
    }
    return AiModels.parse([...listed.values()]);
  });
}
