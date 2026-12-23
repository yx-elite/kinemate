import { describe, expect, it, vi } from "vitest";
import { valueStore } from "./value-store";

describe("a value store", () => {
  it("tells those who watch it once its value changes, and nobody when it stays the same", () => {
    const store = valueStore({ id: "a", at: 1 }, (one, other) => one.id === other.id);
    const watcher = vi.fn();
    const stop = store.watch(watcher);
    store.put({ id: "a", at: 2 });
    expect(watcher).not.toHaveBeenCalled();
    store.put({ id: "b", at: 2 });
    expect(watcher).toHaveBeenCalledTimes(1);
    expect(store.now()).toEqual({ id: "b", at: 2 });
    stop();
    store.put({ id: "c", at: 2 });
    expect(watcher).toHaveBeenCalledTimes(1);
  });
});
