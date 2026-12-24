import { type AppSettings, DEFAULT_SETTINGS, pinOf } from "@kinemate/schema";
import { useEffect } from "react";
import { expect, it, vi } from "vitest";
import { usePins } from "@/hooks/use-pins";
import { testPage } from "@/testing/page";
import { SavedChoices } from "./saved-choices";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }) }));

let pins: ReturnType<typeof usePins>;
function Page() {
  const now = usePins();
  useEffect(() => void (pins = now));
  return null;
}
const app = (saved: AppSettings) => (
  <SavedChoices saved={saved} provider={null}>
    <Page />
  </SavedChoices>
);

it("a pin goes with its module, so a new module of the same name isn't pinned", async () => {
  const infeed = pinOf("w", "infeed");
  const { show } = testPage();
  await show(app({ ...DEFAULT_SETTINGS, pinned: [infeed, "b"] }));
  expect(pins.isPinned(infeed)).toBe(true);
  // The helper takes the pin of a deleted module off, and the page is read again.
  await show(app({ ...DEFAULT_SETTINGS, pinned: ["b"] }));
  expect([infeed, "b"].map(pins.isPinned)).toEqual([false, true]);
});
