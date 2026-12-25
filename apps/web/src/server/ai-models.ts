import { adapterFor, aiChanges } from "@kinemate/ai";
import { type AiModel, isClaude, KNOWN_MODELS, type ProviderKind } from "@kinemate/schema";
import { loadSettings } from "@kinemate/workspace";
import { connectionOf } from "./ai-runs";

const KEEP_MS = 10 * 60_000;

/** The last list of each program, by the way it runs. */
const kept = new Map<string, { at: number; changes: number; models: Promise<AiModel[]> }>();

/** The models Kinemate knows without asking: Claude's. Another program's are only its own to say. */
const knownModels = (kind: ProviderKind): AiModel[] => (isClaude(kind) ? KNOWN_MODELS : []);

/**
 * The models an AI offers: `kind`'s, or those of the one you chose. Asked again after 10 minutes or
 * once Settings may have changed the way it runs (`aiChanges`). Before the AI is set up, or when it can't answer, the
 * models Kinemate knows.
 */
export async function aiModels(kind?: ProviderKind): Promise<AiModel[]> {
  const asked = kind ?? (await loadSettings()).provider?.kind;
  if (!asked) return KNOWN_MODELS;
  const known = knownModels(asked);
  const changes = aiChanges();
  const connection = await connectionOf(asked).catch(() => undefined);
  if (!connection) return known;
  const key = `${connection.program}\n${connection.kind}`;
  let listed = kept.get(key);
  if (!listed || listed.changes !== changes || Date.now() - listed.at > KEEP_MS) {
    listed = { at: Date.now(), changes, models: adapterFor(connection.kind).listModels(connection) };
    kept.set(key, listed);
  }
  return listed.models.then(
    (models) => (models.length > 0 ? models : known),
    () => {
      // Asked again next time: the program may only have been busy updating.
      kept.delete(key);
      return known;
    },
  );
}
