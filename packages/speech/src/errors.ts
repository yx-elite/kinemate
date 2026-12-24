import type { Said } from "@kinemate/words";
import { KinemateError } from "@kinemate/workspace";

/** A model could not be downloaded or loaded, or what you said could not be written down. */
export class SpeechError extends KinemateError {
  constructor(said: Said, options?: ErrorOptions) {
    super("SPEECH", said, options);
  }
}
