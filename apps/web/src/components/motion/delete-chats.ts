/**
 * Deletes each of `ids` with `remove`. When one fails, the others still go: `onSome` then reads the list again, so none that is gone
 * stays in it, and the first failure is thrown for the dialog to say.
 */
export async function deleteChats(ids: readonly string[], remove: (id: string) => Promise<unknown>, onSome: () => void): Promise<void> {
  const ended = await Promise.allSettled(ids.map(remove));
  const failed = ended.find((one) => one.status === "rejected");
  if (!failed) return;
  onSome();
  throw failed.reason;
}
