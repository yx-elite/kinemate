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
  /** The folder the models are downloaded to. */
  folder: z.string(),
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
