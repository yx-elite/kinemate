/**
 * Lets the helper go on when nobody reads its output any more, such as after the terminal it was started
 * in is shut. Every line it writes then fails, and Next.js writes a line for each failure, so without this
 * the helper would write failures for ever, on a processor of its own.
 */
export function keepOnWithoutOutput() {
  for (const output of [process.stdout, process.stderr]) output.on("error", () => {});
}
