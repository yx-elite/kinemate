/** Every error Kinemate shows to a person. The `code` tells a screen which message to show. */
export class KinemateError extends Error {
  readonly code: string;

  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
  }
}

/** A file exists but its content doesn't match its shape. `field` names the wrong part, such as "theme". */
export class InvalidFileError extends KinemateError {
  readonly field: string;

  constructor(path: string, field: string, problem: string) {
    super("INVALID_FILE", `${path}: ${field ? `"${field}" ` : ""}${problem}`);
    this.field = field;
  }
}

/** A file was written by a newer Kinemate. */
export class NewerFormatError extends KinemateError {
  constructor(path: string, found: number, known: number) {
    super("NEWER_FORMAT", `${path} uses format ${found}, but this Kinemate reads up to format ${known}. Update Kinemate.`);
  }
}

/** The disk stayed busy after every retry. */
export class BusyError extends KinemateError {
  constructor(cause: unknown) {
    super("FILE_BUSY", "Another program is still using the file. Close it and try again.", { cause });
  }
}
