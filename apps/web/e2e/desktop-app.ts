import type { Page } from "@playwright/test";

// A stand-in for the desktop app's bridge (`apps/desktop/preload.cjs`), so a test's page believes it
// runs in the app: the update that waits, and the window the page's top row asks things of.

export type WindowState = { maximised: boolean; fullScreen: boolean };

/** What the stand-in lets a test do and see. */
export type FakeApp = {
  /** Says a version finished downloading. */
  announce: (version: string) => void;
  /** How often the page asked to restart for the update. */
  restarts: number;
  /** What the page asked of the window, in order: "minimise", "toggleMaximise" or "close". */
  asked: string[];
  /** Which languages the page said it shows, in order. */
  languages: string[];
  /** Says the window was maximised, restored or went full screen. */
  tell: (state: WindowState) => void;
};

export const fakeApp = (page: Page) => page.evaluateHandle(() => (window as unknown as { fakeApp: FakeApp }).fakeApp);

/**
 * Makes the page believe it runs in the desktop app on `platform`, with the version `ready`
 * downloaded and waiting, if any. Its restart never ends, as the real app quits.
 */
export const inDesktopApp = (page: Page, { platform = "darwin", ready = null }: { platform?: "darwin" | "win32"; ready?: string | null } = {}) =>
  page.addInitScript(
    ({ platform, ready }) => {
      const versions = new Set<(version: string) => void>();
      const states = new Set<(state: WindowState) => void>();
      const app: FakeApp = { announce: (version) => versions.forEach((listener) => listener(version)), restarts: 0, asked: [], languages: [], tell: (state) => states.forEach((listener) => listener(state)) };
      const ask = (what: string) => async () => void app.asked.push(what);
      Object.assign(window, {
        fakeApp: app,
        kinemateDesktop: {
          updateReady: async () => ready,
          onUpdateReady: (listener: (version: string) => void) => {
            versions.add(listener);
            return () => versions.delete(listener);
          },
          restartToUpdate: () => {
            app.restarts += 1;
            return new Promise(() => {});
          },
          showsLanguage: (locale: string) => void app.languages.push(locale),
          platform,
          window: {
            state: async () => ({ maximised: false, fullScreen: false }),
            onState: (listener: (state: WindowState) => void) => {
              states.add(listener);
              return () => states.delete(listener);
            },
            minimise: ask("minimise"),
            toggleMaximise: ask("toggleMaximise"),
            close: ask("close"),
          },
        },
      });
    },
    { platform, ready },
  );
