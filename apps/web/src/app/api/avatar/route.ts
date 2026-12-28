import { createAvatar } from "@dicebear/core";
import * as notionists from "@dicebear/notionists";
import { avatarPastels } from "@kinemate/design";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";

const pastels = avatarPastels.map((colour) => colour.slice(1));
const MOST_CACHED = 256;
const drawn = new Map<string, string>();

const query = z.object({
  seed: z.string().min(1).max(128),
  colour: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.number().int().min(0).max(pastels.length - 1)),
});

/** Draws a face SVG on the helper so `@dicebear/notionists` stays out of client bundles. */
function drawOnce(seed: string, colour: number): string {
  const key = `${colour}:${seed}`;
  const cached = drawn.get(key);
  if (cached !== undefined) {
    drawn.delete(key);
    drawn.set(key, cached);
    return cached;
  }
  const svg = createAvatar(notionists, {
    seed,
    // Two neighbouring pastels, so each person's background is soft and their own.
    backgroundColor: [pastels[colour], pastels[(colour + 1) % pastels.length]],
    backgroundType: ["gradientLinear"],
    backgroundRotation: [135],
  }).toString();
  if (drawn.size >= MOST_CACHED) {
    const oldest = drawn.keys().next().value;
    if (oldest !== undefined) drawn.delete(oldest);
  }
  drawn.set(key, svg);
  return svg;
}

export const GET = defineRoute({
  input: query,
  handler: async ({ seed, colour }) =>
    new Response(drawOnce(seed, colour), {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=31536000, immutable",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    }),
});
