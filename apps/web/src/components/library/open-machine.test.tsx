import type { SampleState } from "@kinemate/schema";
import { beforeEach, expect, it, vi } from "vitest";
import { openPage } from "@/testing/open-page";

// Making a workspace from a machine takes a moment. Who shut the window or left meanwhile stays where they are.

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), delete: vi.fn(async () => null) }));
vi.mock("@/lib/api", () => ({ api }));
const [take, push] = vi.hoisted(() => [vi.fn(), vi.fn()]);
vi.mock("@/components/saved-choices", () => ({ useSavedChoices: () => ({ take }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/hooks/use-online", () => ({ useOnline: () => true }));

import { useSample } from "@/components/guide/use-sample";
import { useLibrary } from "./use-library";

const machine = (id: string, guide: boolean): SampleState => ({ id, name: id, guide, edition: 1, tags: [], here: true, update: false, size: 1, unpacked: 1, done: null });
const [cell, vehicle] = [machine("cell", true), machine("vehicle", false)];
const guide = { workspaceId: "w", moduleId: "cell", sample: "cell", done: [], hidden: false };
/** The helper made the workspace it was asked for last. */
let made: () => void;
beforeEach(() => {
  vi.clearAllMocks();
  api.get.mockResolvedValue({ offline: false, samples: [cell, vehicle] });
  api.post.mockImplementation((address: string) => {
    const id = address.split("/")[1];
    return new Promise((resolve) => (made = () => resolve({ workspaceId: "w", moduleId: id, motion: false, ...(id === "cell" && { guide }) })));
  });
});

const openSample = async () => {
  const page = await openPage(() => useSample());
  const goes = vi.fn();
  await page.does(() => void page.now.start(goes));
  expect(page.now.busy).toBe("opening");
  return { page, goes };
};
const openInLibrary = async () => {
  const page = await openPage(useLibrary);
  await page.does(() => void page.now.open(cell));
  expect(page.now.stand(cell)).toBe("opening");
  return page;
};

it("goes to the new machine when you wait for it", async () => {
  const { page, goes } = await openSample();
  await page.does(made);
  expect(goes).toHaveBeenCalledTimes(1);
  const library = await openInLibrary();
  await library.does(made);
  expect(push).toHaveBeenCalledTimes(1);
});

// The workspace is made by then, and so is its guide: both must show.
it("stays where you are when you shut the guide's window meanwhile", async () => {
  const { page, goes } = await openSample();
  await page.leaves();
  await page.does(made);
  expect(goes).not.toHaveBeenCalled();
  expect(take).toHaveBeenCalledWith({ guide });
});

it("stays where you are when you left the Library meanwhile", async () => {
  const page = await openInLibrary();
  await page.leaves();
  await page.does(made);
  expect(push).not.toHaveBeenCalled();
  expect(take).toHaveBeenCalledWith({ guide });
});

it("stays in the Library when you shut the machine's window meanwhile, and opens it the next time", async () => {
  const page = await openInLibrary();
  await page.does(() => page.now.stay("cell"));
  await page.does(made);
  expect(push).not.toHaveBeenCalled();
  expect(page.now.stand(cell)).toBe("here");
  await page.does(() => void page.now.open(cell));
  await page.does(made);
  expect(push).toHaveBeenCalledTimes(1);
});

it("goes to the machine you opened last, not to the one whose window you shut", async () => {
  const page = await openInLibrary();
  const firstMade = made;
  await page.does(() => page.now.stay("cell"));
  await page.does(() => void page.now.open(vehicle));
  await page.does(firstMade);
  expect(push).not.toHaveBeenCalled();
  expect(page.now.stand(vehicle)).toBe("opening");
  await page.does(made);
  expect(push.mock.calls).toEqual([[expect.stringContaining("vehicle")]]);
});

it("still goes to the machine you opened when you shut the window of another one", async () => {
  const page = await openInLibrary();
  await page.does(() => page.now.stay("vehicle"));
  await page.does(made);
  expect(push.mock.calls).toEqual([[expect.stringContaining("cell")]]);
});

// Cancel stands where Download stood, so the second press of a double-click lands on it.
it("goes on with a download when Download is double-clicked, and cancels it at a later press", async () => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(10_000);
  const going = { ...vehicle, here: false, done: 0 };
  api.post.mockResolvedValue({ offline: false, samples: [cell, going] });
  const page = await openPage(useLibrary);
  await page.does(() => void page.now.download(vehicle));
  expect(page.now.stand(going)).toBe("downloading");
  clock.mockReturnValue(10_450);
  await page.does(() => void page.now.cancel(going));
  expect(api.delete).not.toHaveBeenCalled();
  clock.mockReturnValue(10_700);
  await page.does(() => void page.now.cancel(going));
  expect(api.delete).toHaveBeenCalledWith("samples/vehicle", {});
  clock.mockRestore();
});

// And Download comes back in the place of Cancel, for the second press of a double-click there.
it("only cancels a download when Cancel is double-clicked, and starts it again at a later press", async () => {
  const clock = vi.spyOn(performance, "now").mockReturnValue(10_000);
  const away = { ...vehicle, here: false };
  const going = { ...away, done: 0.5 };
  api.post.mockResolvedValue({ offline: false, samples: [cell, going] });
  const page = await openPage(useLibrary);
  await page.does(() => void page.now.cancel(going));
  expect(api.delete).toHaveBeenCalledTimes(1);
  clock.mockReturnValue(10_450);
  await page.does(() => void page.now.download(away));
  expect(api.post).not.toHaveBeenCalled();
  // Another machine has its own button, which starts at once.
  await page.does(() => void page.now.download({ ...cell, here: false }));
  expect(api.post).toHaveBeenLastCalledWith("samples/cell", expect.anything(), {});
  clock.mockReturnValue(10_700);
  await page.does(() => void page.now.download(away));
  expect(api.post).toHaveBeenLastCalledWith("samples/vehicle", expect.anything(), {});
  // One that fails at once can be tried again at once.
  clock.mockReturnValue(10_800);
  await page.does(() => void page.now.download(away));
  expect(api.post).toHaveBeenCalledTimes(3);
  clock.mockRestore();
});
