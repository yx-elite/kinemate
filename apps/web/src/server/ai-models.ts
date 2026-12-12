import { listModels } from "@kinemate/ai";
import { type AiModel, KNOWN_MODELS } from "@kinemate/schema";
import { yourClaudeCode } from "./ai-runs";

const KEEP_MS = 10 * 60_000;

/** The last list, by the Claude Code and the way it runs that gave it. */
const kept: { key?: string; at: number; models?: Promise<AiModel[]> } = { at: 0 };

/**
 * The models your Claude Code offers, asked again after 10 minutes or once Settings changes the way
 * it runs. Before the AI is set up, or when Claude Code can't answer, the models Kinemate knows.
 */
export async function aiModels(): Promise<AiModel[]> {
  const setup = await yourClaudeCode().catch(() => undefined);
  if (!setup) return KNOWN_MODELS;
  const key = `${setup.program}\n${setup.mode}`;
  let models = kept.models;
  if (!models || kept.key !== key || Date.now() - kept.at > KEEP_MS) {
    models = listModels(setup.program, setup.mode, setup.apiKey);
    Object.assign(kept, { key, at: Date.now(), models });
  }
  return models.then(
    (models) => (models.length > 0 ? models : KNOWN_MODELS),
    () => {
      // Asked again next time: Claude Code may only have been busy updating.
      kept.at = 0;
      return KNOWN_MODELS;
    },
  );
}
