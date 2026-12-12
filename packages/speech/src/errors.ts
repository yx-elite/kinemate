import { KinemateError } from "@kinemate/workspace";

/** A model could not be downloaded or loaded, or what you said could not be written down. Always in plain words. */
export class SpeechError extends KinemateError {
  constructor(message: string, options?: ErrorOptions) {
    super("SPEECH", message, options);
  }
}
