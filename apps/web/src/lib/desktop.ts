import { useEffect, useState, useSyncExternalStore } from "react";

/** How the app's window stands: filling the screen's work area, or the whole screen. */
export type WindowState = { maximised: boolean; fullScreen: boolean };

/** What the desktop app lets a page ask of it (`apps/desktop/preload.cjs`). In a plain browser it isn't there. */
type DesktopBridge = {
  /** The version downloaded and waiting to be installed, or null. */
  updateReady(): Promise<string | null>;
  /** Calls `listener` when a version is ready. Returns a function that stops listening. */
  onUpdateReady(listener: (version: string) => void): () => void;
  /** Quits, installs the waiting version and opens it. */
  restartToUpdate(): Promise<void>;
  /** Says which language the page shows, so the app's own menu is in it too. */
  showsLanguage(locale: string): void;
  /** The system the app runs on: the page draws its top row for it. */
  platform: "darwin" | "win32";
  /** The window's buttons, for the top row the page draws: the app hides the system's title bar. */
  window: {
    state(): Promise<WindowState>;
    /** Calls `listener` when the window is maximised, restored or goes full screen. Returns a function that stops listening. */
    onState(listener: (state: WindowState) => void): () => void;
    minimise(): Promise<void>;
    toggleMaximise(): Promise<void>;
    close(): Promise<void>;
  };
};

declare global {
  interface Window {
    kinemateDesktop?: DesktopBridge;
  }
}

type UpdateState = {
  /** The version waiting to be installed, or null. */
  version: string | null;
  /** The version came while the page was open, so its notice may rise in. One found at the page's start is simply there. */
  arrived: boolean;
  /** The app is quitting to install it. */
  restarting: boolean;
};

const NONE: UpdateState = { version: null, arrived: false, restarting: false };

let state = NONE;
const watchers = new Set<() => void>();
let stopListening: (() => void) | undefined;

function set(change: Partial<UpdateState>) {
  state = { ...state, ...change };
  for (const watcher of watchers) watcher();
}

/** Every notice shares one answer: the first to show asks the app, the last to go stops listening. */
function watch(watcher: () => void) {
  const desktop = window.kinemateDesktop;
  if (desktop && watchers.size === 0) {
    stopListening = desktop.onUpdateReady((version) => set({ version, arrived: true }));
    void desktop.updateReady().then(
      // An answer that comes after the app announced a version never undoes it.
      (version) => version && !state.version && set({ version }),
      () => undefined,
    );
  }
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
    if (watchers.size === 0) stopListening?.();
  };
}

/** Quits the app, installs the waiting version and opens it. A second call while it quits does nothing. */
export async function restartToUpdate() {
  const desktop = window.kinemateDesktop;
  if (!desktop || state.restarting) return;
  set({ restarting: true });
  try {
    await desktop.restartToUpdate();
  } catch {
    // The app stayed open, so the button works again.
    set({ restarting: false });
  }
}

/** The update the desktop app has downloaded. In a browser, and until the app answers, there is none. */
export const useUpdateReady = () => useSyncExternalStore(watch, () => state, () => NONE);

const never = () => () => {};

/** The desktop app's bridge. Null in a browser, and in the first HTML, so nothing of the app's top row is drawn there. */
export const useDesktop = () => useSyncExternalStore(never, () => window.kinemateDesktop ?? null, () => null);

const PLAIN: WindowState = { maximised: false, fullScreen: false };

/** How the desktop app's window stands now. A plain window until the app answers. */
export function useWindowState(): WindowState {
  const desktop = useDesktop();
  const [state, setState] = useState(PLAIN);
  useEffect(() => {
    if (!desktop) return;
    let told = false;
    const stop = desktop.window.onState((next) => {
      told = true;
      setState(next);
    });
    // An answer that comes after the app told a newer state never undoes it.
    void desktop.window.state().then((next) => !told && setState(next), () => undefined);
    return stop;
  }, [desktop]);
  return state;
}
