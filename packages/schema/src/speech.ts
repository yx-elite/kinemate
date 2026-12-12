import { z } from "zod";
import { VoiceSettings } from "./settings.ts";

/** One speech model in Settings › Voice: what it is, and whether this computer has it. */
export const SpeechModelState = z.object({
  id: z.string(),
  name: z.string(),
  /** One line on what it is good at. */
  note: z.string(),
  quality: z.string(),
  /** The download, in bytes. */
  size: z.number(),
  licence: z.string(),
  /** It only understands English. */
  englishOnly: z.boolean(),
  installed: z.boolean(),
  /** How far its download is, while it downloads. */
  download: z.object({ done: z.number(), total: z.number() }).nullable(),
  /** Why the last download failed, until the next one starts. */
  problem: z.string().optional(),
});
export type SpeechModelState = z.infer<typeof SpeechModelState>;

/** What the helper says about voice input: the models, where they are kept, and your choices. */
export const SpeechState = z.object({
  models: z.array(SpeechModelState),
  voice: VoiceSettings,
  /** Which keys are saved in the keychain. The keys themselves never leave the helper. */
  keys: z.object({ openai: z.boolean(), service: z.boolean() }),
  /** The chosen speech model can write down what you say now. */
  ready: z.boolean(),
});
export type SpeechState = z.infer<typeof SpeechState>;

/** What you said, written down. */
export const Transcript = z.object({ text: z.string() });
export type Transcript = z.infer<typeof Transcript>;

/** A dictation the helper has started: the page sends its sound to `/api/speech/live/<id>`. */
export const LiveStart = z.object({ id: z.uuid() });
export type LiveStart = z.infer<typeof LiveStart>;

/** What the helper asks for to start a dictation: the workspace's and module's names, to help spell them. */
export const LiveAsk = z.object({ names: z.array(z.string().max(100)).max(4).default([]) });
export type LiveAsk = z.infer<typeof LiveAsk>;

/**
 * What is written down so far while you speak. `committed` stays as it is; `tentative` may still
 * change, so the bar shows it greyed.
 */
export const LiveText = z.object({ committed: z.string(), tentative: z.string() });
export type LiveText = z.infer<typeof LiveText>;
