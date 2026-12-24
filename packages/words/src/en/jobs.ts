/** Why reading a STEP file or making its 3D model failed. */
export const jobs = {
  notStep: "This file is not a STEP file.",
  noParts: "This STEP file lists no parts.",
  // OpenCascade is the program that reads STEP files. Keep its name.
  cannotRead: "OpenCascade couldn't read this STEP file.",
  noSolids: "This STEP file has no solid parts Kinemate can show.",
  tooBig: 'The part "{{part}}" alone needs more memory than this computer has.',
  crashed: "Processing stopped unexpectedly. Try again, or send the details to the Kinemate team.",
  stoppedElsewhere: "Processing stopped on {{person}}'s computer.",
  // The worker reads the STEP file, and the pack program makes the 3D files the window opens. Both are parts of Kinemate.
  workerMissing: "Kinemate's geometry worker isn't installed. Run `uv sync` in the Kinemate folder.",
  packerMissing: "Kinemate's pack program isn't in the Kinemate folder. Get Kinemate again.",
  workerWroteNothing: "The worker said it was done, but wrote no {{file}}.",
  packerWroteNothing: "The pack program said it was done, but wrote no {{file}}.",
  leftOut_one: "{{count}} part has no solid shape and is left out.",
  leftOut_other: "{{count}} parts have no solid shape and are left out.",
} as const;
