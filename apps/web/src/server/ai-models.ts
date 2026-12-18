import { adapterFor } from "@kinemate/ai";
import { type AiModel, KNOWN_MODELS } from "@kinemate/schema";
import { yourConnection } from "./ai-runs";

const KEEP_MS = 10 * 60_000;

/** The last list, by the program and the way it runs that gave it. */
const kept: { key?: string; at: number; models?: Promise<AiModel[]> } = { at: 0 };

/**
 * The models your AI offers, asked again after 10 minutes or once Settings changes the way it
 * runs. Before the AI is set up, or when it can't answer, the models Kinemate knows.
 */
export async function aiModels(): Promise<AiModel[]> {
  const connection = await yourConnection().catch(() => undefined);
  if (!connection) return KNOWN_MODELS;
  const key = `${connection.program}\n${connection.kind}`;
  let models = kept.models;
  if (!models || kept.key !== key || Date.now() - kept.at > KEEP_MS) {
    models = adapterFor(connection.kind).listModels(connection);
    Object.assign(kept, { key, at: Date.now(), models });
  }
  return models.then(
    (models) => (models.length > 0 ? models : KNOWN_MODELS),
    () => {
      // Asked again next time: the program may only have been busy updating.
      kept.at = 0;
      return KNOWN_MODELS;
    },
  );
}
