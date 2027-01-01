import { expect, it, vi } from "vitest";
import { deleteChats } from "./delete-chats";

it("reads the list again when one of several chats can't be deleted, once the others are gone", async () => {
  const gone: string[] = [];
  const remove = async (id: string) => {
    if (id === "a") throw new Error("The disk is full.");
    await Promise.resolve();
    gone.push(id);
  };
  const onSome = vi.fn(() => expect(gone).toEqual(["b", "c"]));
  await expect(deleteChats(["a", "b", "c"], remove, onSome)).rejects.toThrow("The disk is full.");
  expect(onSome).toHaveBeenCalledOnce();
});
