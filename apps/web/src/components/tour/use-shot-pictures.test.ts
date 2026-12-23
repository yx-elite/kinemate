import { describe, expect, it, vi } from "vitest";
import { pictureStore } from "./use-shot-pictures";

/** A store whose drawings wait until `run` lets the next one go, and says whether one was waiting. */
function store() {
  let waiting: (() => void) | undefined;
  const pictures = pictureStore((run) => {
    waiting = run;
    return () => void (waiting = undefined);
  });
  const run = () => {
    const next = waiting;
    waiting = undefined;
    next?.();
    return next !== undefined;
  };
  return { pictures, run, runAll: () => void (run() && [...Array(9)].forEach(run)) };
}

describe("the shots' pictures", () => {
  it("are drawn one at a time, the chosen shot's before all others", () => {
    const { pictures, run } = store();
    const drawn: string[] = [];
    const want = (place: string, first = false) => pictures.want(place, `key ${place}`, () => (drawn.push(place), place), first);
    for (const place of ["one", "two"]) want(place);
    want("chosen", true);
    expect(drawn).toEqual([]);
    run();
    expect(drawn).toEqual(["chosen"]);
    while (run());
    expect(drawn).toEqual(["chosen", "one", "two"]);
    expect(pictures.of("two")).toBe("two");
  });

  it("are kept, so the same one is never drawn twice, and the old one shows until the new one is there", () => {
    const { pictures, runAll } = store();
    const draw = vi.fn((picture: string) => picture);
    pictures.want("one", "before", () => draw("before"), false);
    runAll();
    pictures.want("one", "after", () => draw("after"), false);
    expect(pictures.of("one")).toBe("before");
    runAll();
    expect(pictures.of("one")).toBe("after");
    // Undo asks for the first one again.
    pictures.want("one", "before", () => draw("before"), false);
    expect(pictures.of("one")).toBe("before");
    expect(draw).toHaveBeenCalledTimes(2);
  });

  it("are not drawn once nobody wants them, and tell those who watch only of a change", () => {
    const { pictures, runAll } = store();
    const [draw, heard] = [vi.fn(() => "gone"), vi.fn()];
    pictures.watch(heard);
    pictures.want("one", "gone", draw, false)();
    runAll();
    expect(draw).not.toHaveBeenCalled();
    expect(heard).not.toHaveBeenCalled();
    pictures.want("one", "here", () => "here", false);
    runAll();
    pictures.want("one", "same", () => "here", false);
    runAll();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("wait for the 3D view: a drawing that gives nothing leaves the place as it was", () => {
    const { pictures, runAll } = store();
    pictures.want("one", "early", () => undefined, false);
    runAll();
    expect(pictures.of("one")).toBeUndefined();
  });
});
