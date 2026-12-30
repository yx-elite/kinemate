/** Runs once when the helper starts, before it answers anything. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { keepOnWithoutOutput } = await import("@/server/output");
  keepOnWithoutOutput();
  const { freeLocksOnQuit } = await import("@/server/builders");
  const { helperRuns } = await import("@/server/ai-runs");
  const { removeUnfinishedDownloads } = await import("@kinemate/speech");
  const { removeUnfinishedSamples } = await import("@kinemate/library");
  const { removeLocalJobFolders } = await import("@kinemate/workspace");
  // A job folder whose helper no longer runs is a leftover, such as from a crash. Another Kinemate that is
  // open keeps its own. Leftovers do no harm, so failing to delete them never stops the helper.
  await removeLocalJobFolders().catch((error: unknown) => console.error("Kinemate couldn't delete old job folders:", error));
  // No model downloads yet, so a half one is from when the app closed in the middle of it.
  await Promise.all([removeUnfinishedDownloads(), removeUnfinishedSamples()]).catch((error: unknown) => console.error("Kinemate couldn't delete unfinished downloads:", error));
  // A run folder whose helper no longer runs is from a run the app closed in the middle of.
  await helperRuns()
    .closeLeftovers()
    .catch((error: unknown) => console.error("Kinemate couldn't end the AI runs left from before:", error));
  freeLocksOnQuit();
}
