import type { Theme } from "@kinemate/schema";
import { expect, it, vi } from "vitest";
import { openPage } from "@/testing/open-page";
import { useHeldDark } from "./use-dark";

it("keeps the theme a film began with while it records, and follows the page again after", async () => {
  const system = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => system);
  vi.stubGlobal("MutationObserver", class { observe() {} disconnect() {} });
  const turns = (dark: boolean) => () => {
    system.matches = dark;
    system.dispatchEvent(new Event("change"));
  };
  let records = false;
  const page = await openPage(() => {
    (document.documentElement as HTMLElement & { dataset: { theme?: Theme } }).dataset ??= { theme: "system" };
    return useHeldDark(records);
  });
  expect(page.now).toBe(false);
  await page.does(turns(true));
  expect(page.now).toBe(true);

  records = true;
  await page.draws();
  await page.does(turns(false));
  expect(page.now).toBe(true);
  await page.draws();
  expect(page.now).toBe(true);

  records = false;
  await page.draws();
  expect(page.now).toBe(false);
});
