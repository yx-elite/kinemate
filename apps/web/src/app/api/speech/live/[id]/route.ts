import { t } from "@kinemate/words";
import { defineRoute, fail } from "@/server/define-route";
import { cancelLive, feedLive } from "@/server/speech-live";

/**
 * Hears the next piece of a dictation. The body is the sound: 32-bit float samples, little-endian,
 * 16,000 a second, one channel, as the chat's microphone records them. Answers what is written so
 * far, `{ committed, tentative }`.
 */
export const POST = defineRoute({
  fileBody: true,
  handler: async (_, { id }: { id: string }, request) => {
    const body = await request.arrayBuffer();
    if (body.byteLength % 4 !== 0) return fail(400, "BAD_REQUEST", t("speech.errors.notWhole"));
    return feedLive(id, new Float32Array(body));
  },
});

/** Throws a dictation away, such as when you press Cancel. */
export const DELETE = defineRoute({
  handler: async (_, { id }: { id: string }) => {
    await cancelLive(id);
  },
});
