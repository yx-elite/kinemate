import type { MakeTalk } from "@kinemate/schema";

/** `list` with the web pages a search really gave back. Any other address is left out: nobody has seen that page. */
export const withKnownSources = <T extends { source?: string }>(list: readonly T[], known: MakeTalk["sources"]): T[] => list.map((one) => (one.source === undefined || known.some(({ url }) => url === one.source) ? one : { ...one, source: undefined }));
