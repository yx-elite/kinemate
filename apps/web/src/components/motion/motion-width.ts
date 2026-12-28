"use client";

import { useKeptWidth } from "@/hooks/use-kept-width";
import type { Asked } from "./refs";

/** The chat card on a desk: how wide it may be. */
export const MOTION_WIDTH = { least: 296, start: 360, most: 560 };

/** How wide you left the chat card on this browser, and a way to change it. */
export const useMotionWidth = () => useKeptWidth("km-motion-panel", MOTION_WIDTH);

/** What the stage may ask of the chat: open it about steps or shots chosen on the timeline, or parts and groups of the machine, as chips above its box, ready for your words. */
export type ChatHandle = {
  ask: (asked: readonly Asked[]) => void;
  /** Puts words in the box, for you to change and send, such as one of the commands. */
  write: (words: string) => void;
};
