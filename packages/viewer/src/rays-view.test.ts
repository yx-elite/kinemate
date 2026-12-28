import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { canTrace, createRaysView, type Rays, type RaysPicture, type RaysState } from "./rays-view.ts";

const canvas = () => ({ dataset: {}, style: {} as Record<string, string>, remove: vi.fn() });
const container = { clientWidth: 800, clientHeight: 600 } as HTMLElement;
const picture = { focus: 3 } as RaysPicture;

/** A view whose ray tracer draws only when told: `shows` shows a picture, `ends` ends it. */
function made({ wanted = () => picture as RaysPicture | undefined, load }: { wanted?: () => RaysPicture | undefined; load?: () => Promise<never> } = {}) {
  const said: RaysState[] = [];
  const drawings: { asked: RaysPicture; stopped: () => boolean; shows: (share: number) => void; ends: () => void }[] = [];
  const file = new Blob(["png"]);
  const rays: Rays = {
    draw: (asked, stopped, shows) => new Promise((ends) => drawings.push({ asked, stopped, shows, ends })),
    frame: async () => null,
    save: async () => file,
    dispose: vi.fn(),
  };
  const view = createRaysView(container, load ?? (async () => ({ createRays: async () => rays })), wanted, (state) => said.push(state));
  const rest = async (ms = 400) => {
    await vi.advanceTimersByTimeAsync(ms);
    view.rest();
    await vi.advanceTimersByTimeAsync(0);
  };
  return { view, said, drawings, rays, file, rest };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("document", { createElement: canvas });
  vi.stubGlobal("devicePixelRatio", 2);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("starts once the view has rested, shows each finer picture, and says how far it is", async () => {
  const { view, said, drawings, rest } = made();
  await rest(100);
  expect(drawings).toHaveLength(0);
  await rest();
  expect(drawings[0]!.asked).toMatchObject({ focus: 3, width: 1600, height: 1200 });
  expect(view.canvas.style.opacity).toBe("0");
  drawings[0]!.shows(0.1);
  expect(view.canvas.style.opacity).toBe("1");
  drawings[0]!.shows(1);
  expect(said.map(({ state }) => state)).toEqual(["waiting", "drawing", "shown", "shown"]);
  expect(said.at(-1)).toMatchObject({ share: 1 });
  // Nothing begins again while nothing changes.
  drawings[0]!.ends();
  await rest();
  expect(drawings).toHaveLength(1);
});

it("shows the live view at once when something changes, and begins a new picture only after the old one let go", async () => {
  const { view, said, drawings, rest } = made();
  await rest();
  drawings[0]!.shows(0.1);
  view.changed();
  expect(drawings[0]!.stopped()).toBe(true);
  expect(view.canvas.style.opacity).toBe("0");
  expect(said.at(-1)).toEqual({ state: "waiting" });
  await rest();
  expect(drawings).toHaveLength(1);
  drawings[0]!.ends();
  await rest();
  expect(drawings).toHaveLength(2);
  expect(drawings[1]!.stopped()).toBe(false);
});

it("waits while the stage has nothing to draw", async () => {
  const { said, drawings, rest } = made({ wanted: () => undefined });
  await rest();
  expect(drawings).toHaveLength(0);
  expect(said).toEqual([{ state: "waiting" }]);
});

it("gives the picture as a file only while it shows", async () => {
  const { view, drawings, file, rest } = made();
  expect(await view.save()).toBeNull();
  await rest();
  expect(await view.save()).toBeNull();
  drawings[0]!.shows(0.1);
  expect(await view.save()).toBe(file);
  view.changed();
  expect(await view.save()).toBeNull();
});

it("says so once when this computer can't, and leaves the live view on", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const load = vi.fn(async () => Promise.reject(new Error("No room on the chip.")));
  const { view, said, rest } = made({ load });
  await rest();
  expect(said.at(-1)).toEqual({ state: "failed" });
  expect(view.canvas.style.opacity).toBe("0");
  // The live view may get finer again.
  expect(view.busy).toBe(false);
  view.changed();
  await rest();
  expect(said.at(-1)).toEqual({ state: "failed" });
  expect(load).toHaveBeenCalledTimes(1);
});

it("stops and frees everything when the style goes", async () => {
  const { view, said, drawings, rays, rest } = made();
  await rest();
  view.dispose();
  await vi.advanceTimersByTimeAsync(0);
  expect(drawings[0]!.stopped()).toBe(true);
  expect(rays.dispose).toHaveBeenCalled();
  expect(said.at(-1)).toEqual({ state: "off" });
});

it("ray traces only with WebGPU, on a graphics chip of its own with enough room", async () => {
  const chip = (isFallbackAdapter: boolean, maxStorageBufferBindingSize: number) => ({ gpu: { requestAdapter: async () => ({ info: { isFallbackAdapter }, limits: { maxStorageBufferBindingSize } }) } });
  const can = async (navigator: object) => {
    vi.stubGlobal("navigator", navigator);
    return canTrace();
  };
  expect(await can({})).toBe(false);
  expect(await can({ gpu: { requestAdapter: async () => null } })).toBe(false);
  expect(await can({ gpu: { requestAdapter: async () => Promise.reject(new Error("lost")) } })).toBe(false);
  expect(await can(chip(true, 2 ** 31))).toBe(false);
  expect(await can(chip(false, 2 ** 27))).toBe(false);
  expect(await can(chip(false, 2 ** 31))).toBe(true);
});
