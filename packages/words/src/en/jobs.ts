/** Why reading a STEP file or making its 3D model failed. */
export const jobs = {
  notStep: "This file is not a STEP file. Export the model from your CAD program as STEP.",
  noParts: "This STEP file lists no parts. Export the model again from your CAD program.",
  // Never names the program that reads STEP files: nobody outside Kinemate knows it.
  cannotRead: "Error loading STEP file. Please try again.",
  noSolids: "This STEP file has no solid parts. Export the model again as solids, not surfaces.",
  tooBig: 'The part "{{part}}" alone needs more memory than this computer has. Simplify it in your CAD program, or use a computer with more memory.',
  crashed: "Processing stopped unexpectedly. Try again, or send the details to the Kinemate team.",
  stoppedElsewhere: "Processing stopped on {{person}}'s computer.",
  // The programs in Kinemate that do the work are missing. This one is for someone who runs it from its code.
  workerMissing: "Kinemate's installation is incomplete. Run `uv sync` in the Kinemate folder.",
  incomplete: "Kinemate's installation is incomplete. Reinstall Kinemate.",
  // They are there, but the system or a virus scanner didn't let them start.
  workerNotStarted: "Kinemate couldn't start processing. Your virus scanner may be blocking it. Allow Kinemate, then try again.",
  leftOut_one: "{{count}} part has no solid shape and is left out.",
  leftOut_other: "{{count}} parts have no solid shape and are left out.",
} as const;
