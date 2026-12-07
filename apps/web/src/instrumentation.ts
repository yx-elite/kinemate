/** Runs once when the helper starts, before it answers anything. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { freeLocksOnQuit } = await import("@/server/builders");
  freeLocksOnQuit();
}
