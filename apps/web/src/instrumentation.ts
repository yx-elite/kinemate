/** Runs once when the helper starts, before it answers anything. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { freeLocksOnQuit } = await import("@/server/builders");
  const { removeLocalJobFolders } = await import("@kinemate/workspace");
  // No job runs yet, so every job folder on this computer's disk is a leftover, such as from a
  // crash. Leftovers do no harm, so failing to delete them never stops the helper.
  await removeLocalJobFolders().catch((error: unknown) => console.error("Kinemate couldn't delete old job folders:", error));
  freeLocksOnQuit();
}
