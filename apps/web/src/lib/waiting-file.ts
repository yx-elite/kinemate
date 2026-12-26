import type { Revision } from "@kinemate/schema";

/** The newer STEP file that waits for the module to update to it, while the module is on another one (`on`). `revisions` is newest first. Only the newest one: it is the one to go on with. */
export const waitingFile = <R extends Pick<Revision, "id" | "waits">>(revisions: readonly R[], on: string | null | undefined): R | null => (revisions[0]?.waits && on && revisions[0].id !== on ? revisions[0] : null);
