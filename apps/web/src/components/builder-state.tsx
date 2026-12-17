"use client";

import { type LockAction, ModuleChanged, shownName, WindowLockState } from "@kinemate/schema";
import { AppWindow } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, use, useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { HandGrabIcon } from "@/components/icons/hand-grab";
import { LockOpenIcon } from "@/components/icons/lock-open";
import { HammerIcon } from "@/components/icons/hammer";
import type { DotState } from "@/components/status-dot";
import { type AnimatedIcon, still } from "@/components/still-icon";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api } from "@/lib/api";
import { moduleApi } from "@/lib/hrefs";
import { moduleChanged } from "@/lib/module-signals";
import { windowId } from "@/lib/window-id";

/** How often a screen asks for the lock, so changes made elsewhere show within a few seconds. */
export const ASK_EVERY = 3_000;

type Builder = {
  /** The module this is about. */
  module: { workspaceId: string; moduleId: string };
  /** Undefined until the helper first answers. */
  view?: LockView;
  /** True only in the window that builds. Edit controls work only then. */
  canEdit: boolean;
  /** The name you show, while this window builds: who approved a step, for one. */
  you?: string;
  /** True while an action runs. */
  busy: boolean;
  act: (action: LockAction) => void;
};

const BuilderContext = createContext<Builder | null>(null);

/** Keeps one module's lock up to date for this window, and lets its screen parts change it. */
export function BuilderProvider({ workspaceId, moduleId, children }: { workspaceId: string; moduleId: string; children: ReactNode }) {
  const path = moduleApi(workspaceId, moduleId, "lock");
  const [state, setState] = useState<WindowLockState>();
  const [busy, startTransition] = useTransition();
  // Answers can arrive out of order. Only an answer to a newer question replaces the one shown.
  const order = useRef({ sent: 0, shown: 0 });

  async function ask(send: () => Promise<WindowLockState>) {
    const question = ++order.current.sent;
    const answer = await send();
    if (question > order.current.shown) {
      order.current.shown = question;
      setState(answer);
    }
  }

  // A failed read keeps the state shown. The next one tries again.
  const read = () => ask(() => api.get(`${path}?window=${windowId()}`, WindowLockState)).catch(() => undefined);

  useReadWhileShown(read, ASK_EVERY);
  const readIfShown = useEffectEvent(() => {
    if (!document.hidden) void read();
  });

  const staleAt = state?.kind === "theirs-checking" || state?.kind === "unknown-checking" || state?.kind === "mine-checking" ? state.staleAt : undefined;
  const secondsLeft = useSecondsUntil(staleAt);
  // When the countdown ends, ask at once instead of waiting for the next turn.
  useEffect(() => {
    if (secondsLeft === 0) readIfShown();
  }, [secondsLeft]);

  function act(action: LockAction) {
    startTransition(async () => {
      try {
        await ask(() => api.post(path, WindowLockState, { window: windowId(), action }));
      } catch (failure) {
        toast.error((failure as Error).message);
        await read();
      }
    });
  }

  useFollowChanges(moduleApi(workspaceId, moduleId, "changed"), state?.kind);

  const view = state && { ...describeLock(state, secondsLeft), kind: state.kind };
  const you = state?.kind === "mine" ? shownName(state.lock.builder) : undefined;
  return <BuilderContext value={{ module: { workspaceId, moduleId }, view, canEdit: state?.kind === "mine", you, busy, act }}>{children}</BuilderContext>;
}

/**
 * While someone else builds, asks every few seconds whether the module changed, and once more each
 * time the lock changes hands, as the builder may have saved just before they stopped, and when the
 * tab comes back, as a whole turn of building may have passed while it was hidden. When it moved,
 * the page reads again: the server's part once, which brings the look and the placement, and every
 * part that reads for itself, through `moduleChanged`. The window that builds asks no more: its own
 * saves are no news to it.
 */
function useFollowChanges(path: string, kind: WindowLockState["kind"] | undefined) {
  const router = useRouter();
  const watching = kind !== undefined && kind !== "mine" && kind !== "free";
  /** When the module last changed, as far as the page shows. Undefined until the first read, and while this window builds. */
  const seen = useRef<string>(undefined);
  /** Whether this window built since the last read: someone may have changed the module before the next one, so it reads again in any case. */
  const built = useRef(false);
  const now = useRef(kind);
  /** Reads run one after another, so two never both find the same move. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const read = () => {
    queue.current = queue.current
      .then(async () => {
        const { changedAt } = await api.get(path, ModuleChanged);
        if (now.current === "mine") {
          seen.current = undefined;
          built.current = true;
          return;
        }
        if (seen.current === undefined ? built.current : seen.current !== changedAt) {
          router.refresh();
          moduleChanged();
        }
        seen.current = changedAt;
        built.current = false;
      })
      // A failed read changes nothing. The next one tries again.
      .catch(() => undefined);
    return queue.current;
  };
  // Every few seconds only while someone else builds; once when the tab comes back, unless this window builds.
  useReadWhileShown(() => (now.current === "mine" ? Promise.resolve() : read()), watching ? ASK_EVERY : undefined);
  const readOnce = useEffectEvent(() => void read());
  useEffect(() => {
    now.current = kind;
    if (kind !== undefined) readOnce();
  }, [kind]);
}

export function useBuilder(): Builder {
  const builder = use(BuilderContext);
  if (!builder) throw new Error("useBuilder needs a BuilderProvider around it.");
  return builder;
}

/** Holds a module's edit controls. In every window that isn't building, the browser greys them all out. */
export function BuilderOnly({ children }: { children: ReactNode }) {
  const { canEdit } = useBuilder();
  return (
    <fieldset disabled={!canEdit} className="min-w-0">
      {children}
    </fieldset>
  );
}

/** Whole seconds until `until` (ms on this computer's clock), counted down once a second. */
function useSecondsUntil(until: number | undefined): number | undefined {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until === undefined) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [until]);
  return until === undefined ? undefined : Math.max(0, Math.ceil((until - now) / 1000));
}

/** The next thing this window can do about the lock. `wait`, such as a countdown, greys it out until it ends. */
export type LockStep = { action: LockAction; label: string; icon: AnimatedIcon; wait?: string };

/** How the screen shows one lock state: the chip, its menu and the read-only banner all read this. */
type LockView = {
  kind: WindowLockState["kind"];
  dot: DotState;
  chip: string;
  title: string;
  detail: string;
  /** Why this window can't change the module. Absent while it builds. */
  reason?: string;
  step?: LockStep;
};

const AppWindowIcon = still(AppWindow);

function describeLock(state: WindowLockState, secondsLeft = 0): Omit<LockView, "kind"> {
  switch (state.kind) {
    case "free":
      return {
        dot: "empty",
        chip: "Nobody is building",
        title: "Nobody is building",
        detail: "Start building to make changes. Others can still look.",
        reason: "Nobody is building this module.",
        step: { action: "take", label: "Start building", icon: HammerIcon },
      };
    case "unknown-checking":
      return {
        dot: "busy",
        chip: "Building: unknown",
        title: "Someone is building",
        detail: "Kinemate can't read who, because the lock file is damaged. If it stays like this, you can take over when the timer ends.",
        reason: "Someone is building this module.",
        step: { action: "take-over", label: "Take over", icon: HandGrabIcon, wait: countdown(secondsLeft) },
      };
    case "unknown-stale":
      return {
        dot: "bad",
        chip: "Building: unknown",
        title: "Nobody can tell who is building",
        detail: "The lock file stayed damaged, so you can take over.",
        reason: "Nobody can tell who is building. You can take over.",
        step: { action: "take-over", label: "Take over", icon: HandGrabIcon },
      };
  }
  const since = new Date(state.lock.since).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const { computer } = state.lock.builder;
  const user = shownName(state.lock.builder);
  switch (state.kind) {
    case "mine":
      return {
        dot: "ok",
        chip: "Building: you",
        title: "You are building",
        detail: `Since ${since}. Others can look, but not change.`,
        step: { action: "stop", label: "Stop building", icon: LockOpenIcon },
      };
    case "mine-other-window":
      return {
        dot: "ok",
        chip: "Building: you, in another window",
        title: "You are building in another window",
        detail: "Only one window can make changes. Move building here to make them in this window.",
        reason: "You are building in another window.",
        step: { action: "take", label: "Build in this window", icon: AppWindowIcon },
      };
    case "mine-checking":
      return {
        dot: "busy",
        chip: "Building: you, checking",
        title: "Checking your last session",
        detail: `Your name is on this lock, on ${computer}, but this Kinemate doesn't hold it. Kinemate is making sure no other Kinemate of yours still builds.`,
        reason: "Kinemate is checking your last session.",
        step: { action: "take", label: "Resume building", icon: HammerIcon, wait: countdown(secondsLeft) },
      };
    case "mine-stopped":
      return {
        dot: "bad",
        chip: "Building: you, stopped",
        title: "Your last session stopped",
        detail: `Kinemate on ${computer} closed before you stopped building. Resume to carry on. Otherwise others can take over about 2 minutes after it closed.`,
        reason: "Your last session stopped while you were building.",
        step: { action: "take", label: "Resume building", icon: HammerIcon },
      };
    case "theirs-alive":
      return { dot: "busy", chip: `Building: ${user}`, title: `${user} is building`, detail: `On ${computer}, since ${since}.`, reason: `${user} is building this module.` };
    case "theirs-checking":
      return {
        dot: "busy",
        chip: `Building: ${user}`,
        title: `${user} is building`,
        detail: `On ${computer}. Kinemate is checking that their Kinemate still runs. If it stays quiet, you can take over when the timer ends.`,
        reason: `${user} is building this module.`,
        step: { action: "take-over", label: "Take over", icon: HandGrabIcon, wait: countdown(secondsLeft) },
      };
    case "theirs-stale":
      return {
        dot: "bad",
        chip: `Building: ${user}`,
        title: `${user} stopped answering`,
        detail: `On ${computer}. Their Kinemate stopped answering, so you can take over.`,
        reason: `${user} stopped answering. You can take over.`,
        step: { action: "take-over", label: "Take over", icon: HandGrabIcon },
      };
  }
}

/** Such as "1:05". */
function countdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
