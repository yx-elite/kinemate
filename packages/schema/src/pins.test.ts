import { describe, expect, it } from "vitest";
import { pinOf, usualOrder } from "./pins.ts";

const thing = (name: string, rest: Partial<Parameters<typeof usualOrder>[0]> = {}) => ({ name, pinned: false, openedAt: null, ...rest });
const names = (things: ReturnType<typeof thing>[]) => things.toSorted(usualOrder).map(({ name }) => name);

describe("usualOrder", () => {
  it("puts the pinned first, then the ones opened last, then the ones changed last, then by name", () => {
    const day = (n: number) => `2026-12-0${n}T08:00:00.000Z`;
    expect(
      names([
        thing("Zone 10"),
        thing("Zone 9"),
        thing("Changed", { updatedAt: day(8) }),
        thing("Opened first", { openedAt: day(1), updatedAt: day(9) }),
        thing("Opened last", { openedAt: day(5) }),
        thing("Pinned, never opened", { pinned: true }),
        thing("Pinned", { pinned: true, openedAt: day(1) }),
      ]),
    ).toEqual(["Pinned", "Pinned, never opened", "Opened last", "Opened first", "Changed", "Zone 9", "Zone 10"]);
  });
});

it("a module's pin is not its workspace's", () => {
  expect(pinOf("w1")).toBe("w1");
  expect(pinOf("w1", "infeed")).toBe("w1/infeed");
});
