import type { RevisionRow } from "@kinemate/schema";

/** A revision that processing has finished, so it has a 3D model and part counts to show. */
export type Processed = RevisionRow & { parts: NonNullable<RevisionRow["parts"]>; model: NonNullable<RevisionRow["model"]> };
export const isProcessed = (revision: RevisionRow): revision is Processed => revision.parts !== null && revision.model !== null;
