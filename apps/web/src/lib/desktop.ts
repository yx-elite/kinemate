import { useSyncExternalStore } from "react";

/** What the desktop app lets a page ask of it (`apps/desktop/preload.cjs`). In a plain browser it isn't there. */
type DesktopBridge = {
  /** The version downloaded and waiting to be installed, or null. */
  updateReady(): Promise<string | null>;
  /** Calls `listener` when a version is ready. Returns a function that stops listening. */
  onUpdateReady(listener: (version: string) => void): () => void;
  /** Quits, installs the waiting version and opens it. */
  restartToUpdate(): Promise<void>;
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
