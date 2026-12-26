import type { RevisionRow } from "@kinemate/schema";
import { moduleApi } from "@/lib/hrefs";

/** A revision that processing has finished, so it has a 3D model and part counts to show. */
export type Processed = RevisionRow & { parts: NonNullable<RevisionRow["parts"]>; model: NonNullable<RevisionRow["model"]> };
export const isProcessed = (revision: RevisionRow): revision is Processed => revision.parts !== null && revision.model !== null;

/** The revision whose machine a page shows: the one the module is on, or the newest processed one while that one has no 3D model yet. `revisions` is newest first. */
export function shownOf(revisions: RevisionRow[]): Processed | null {
  const processed = revisions.filter(isProcessed);
  return processed.find(({ current }) => current) ?? processed[0] ?? null;
}

/** The address of a revision's light 3D file. It changes when the file is made again, so a browser never shows an old one. */
export const farModelSrc = (workspaceId: string, moduleId: string, { id, model }: Processed) => `/api/${moduleApi(workspaceId, moduleId, `revisions/${id}/model/model-far.glb`)}?made=${encodeURIComponent(model.madeAt)}`;
