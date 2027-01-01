import type { Playback, PlayedStep } from "@kinemate/schema";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CustomerPage } from "./customer-page";

vi.mock("@kinemate/viewer", async (real) => ({ ...(await real<object>()), ViewCube: () => null }));
vi.mock("./playback-view", () => ({ PlaybackView: () => null }));

const step: PlayedStep = { id: "s1", do: "move", group: "g1", to: 10, time: 1, start: { first: true }, profile: "smooth" };
const normal = { name: "Normal", steps: [step] };
const empty = { name: "Service", steps: [] };

/** What the page of a file with these cycles shows as it opens, on the first of them. */
function pageOf(cycles: Playback["cycles"]) {
  vi.stubGlobal("document", { fullscreenEnabled: false, documentElement: { dataset: {} } });
  const playback: Playback = { format: 1, name: "Infeed", placement: { up: "z", front: "-y" }, motion: { belts: [], groups: [], stations: [], steps: cycles?.[0]!.steps ?? [step] }, cycles, plays: true, grid: true, views: [], hidden: [], watermark: false };
  const page = renderToStaticMarkup(<CustomerPage playback={playback} src="machine.glb" state="ready" onState={() => {}} />);
  vi.unstubAllGlobals();
  return { cycles: page.includes('aria-label="Cycles"'), player: page.includes('aria-label="Player"') };
}

it("keeps the switch of the cycles in reach on one with no steps, which has no player", () => {
  expect(pageOf([normal, empty])).toEqual({ cycles: true, player: true });
  expect(pageOf([empty, normal])).toEqual({ cycles: true, player: false });
  expect(pageOf(undefined)).toEqual({ cycles: false, player: true });
});
