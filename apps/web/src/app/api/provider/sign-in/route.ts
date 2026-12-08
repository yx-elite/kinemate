import { cancelSignIn, SIGN_IN_WAIT_MS, signInState, startSignIn } from "@kinemate/ai";
import { z } from "zod";
import { defineRoute } from "@/server/define-route";

/** Starts signing in with your own Claude Code, which opens your browser. One runs at a time. */
export const POST = defineRoute({ handler: () => startSignIn() });

/**
 * The sign-in as it is now. With `?wait`, an answer to a sign-in that waits holds on up to 25 s
 * for it to change. The waiting question has its own address, because a browser holds back a
 * Cancel sent to the same address until the waiting question ends.
 */
export const GET = defineRoute({
  input: z.object({ wait: z.string().optional() }),
  handler: ({ wait }) => signInState(wait === undefined ? 0 : SIGN_IN_WAIT_MS),
});

/** Stops the sign-in, and ends Claude Code. */
export const DELETE = defineRoute({ handler: async () => void (await cancelSignIn()) });
