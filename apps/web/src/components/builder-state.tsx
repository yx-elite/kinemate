"use client";

import { type LockAction, ModuleChanged, type NewerModule, shownName, WindowLockState } from "@kinemate/schema";
import { listText, t } from "@kinemate/words";
import { AppWindow } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, startTransition, use, useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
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
import { timeText } from "@/lib/when";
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
  const [busy, startAction] = useTransition();
  const router = useRouter();
  // Answers can arrive out of order. Only an answer to a newer question replaces the one shown.
  const order = useRef({ sent: 0, shown: 0 });
  /** What the newest answer said, also while the page it waits for is still on its way. */
  const newest = useRef<WindowLockState>(undefined);

  async function ask(send: () => Promise<WindowLockState>) {
    const question = ++order.current.sent;
    const answer = await send();
    if (question > order.current.shown) {
      order.current.shown = question;
      show(answer);
    }
  }

  /**
   * Shows an answer. When building comes to this window, the page may be older than the last save of the window that built
   * before. So it is read again first, and building opens here in the same moment the new page shows: no change can start
   * from the old one. The helper refuses the other window by then, so nothing newer can come after.
   */
  function show(answer: WindowLockState) {
    const before = newest.current;
    newest.current = answer;
    // A newer Kinemate's file came while the page was open. What it shows may be from before that file, such as the old motion, and a
    // sync program can give the file an old date, which `useFollowChanges` can't see.
    const newerCame = answer.kind === "newer" && (before?.kind !== "newer" || before.hidden.join() !== answer.hidden.join());
    // The first answer comes just after the page itself.
    if (before === undefined || (answer.kind !== "mine" && !newerCame)) return setState(answer);
    const readAgain = newerCame || before.kind !== "mine";
    startTransition(() => {
      setState(answer);
      if (readAgain) router.refresh();
    });
    if (readAgain) moduleChanged();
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
    startAction(async () => {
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
 * part that reads for itself, through `moduleChanged`. The window that builds asks no more: it read the page
 * again as building came to it, and its own saves are no news to it.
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

/** The next thing this window can do about the lock. `wait`, such as a countdown, greys it out until it ends, and `waiting` is its label with the countdown in it. */
export type LockStep = { action: LockAction; label: string; icon: AnimatedIcon; wait?: string; waiting?: string };

/** How the screen shows one lock state: the chip, its menu and the read-only banner all read this. */
type LockView = {
  kind: WindowLockState["kind"];
  dot: DotState;
  chip: string;
  /** Who it is alone, for a chip in a row with little room. */
  short: string;
  title: string;
  detail: string;
  /** Why this window can't change the module. Absent while it builds. */
  reason?: string;
  step?: LockStep;
  /** What a newer Kinemate saved that this one can't show, as a short line, such as "Not shown: motion". */
  hidden?: string;
};

const AppWindowIcon = still(AppWindow);

function describeLock(state: WindowLockState, secondsLeft = 0): Omit<LockView, "kind"> {
  const time = countdown(secondsLeft);
  const takeOver: LockStep = { action: "take-over", label: t("builder.steps.takeOver"), icon: HandGrabIcon };
  const takeOverSoon: LockStep = { ...takeOver, wait: time, waiting: t("builder.steps.takeOverIn", { time }) };
  switch (state.kind) {
    case "free":
      return {
        dot: "empty",
        chip: t("builder.free.chip"),
        short: t("builder.free.chip"),
        title: t("builder.free.title"),
        detail: t("builder.free.detail"),
        reason: t("builder.free.reason"),
        step: { action: "take", label: t("builder.steps.start"), icon: HammerIcon },
      };
    case "unknown-checking":
      return {
        dot: "busy",
        chip: t("builder.unknown.chip"),
        short: t("builder.short.unknown"),
        title: t("builder.unknown.title"),
        detail: t("builder.unknown.detail"),
        reason: t("builder.unknown.reason"),
        step: takeOverSoon,
      };
    case "unknown-stale":
      return {
        dot: "bad",
        chip: t("builder.unknown.chip"),
        short: t("builder.short.unknown"),
        title: t("builder.unknownStopped.title"),
        detail: t("builder.unknownStopped.detail"),
        reason: t("builder.unknownStopped.reason"),
        step: takeOver,
      };
    case "newer":
      return {
        dot: "empty",
        chip: t("builder.newer.chip"),
        short: t("builder.newer.chip"),
        title: t("builder.newer.title"),
        detail: t("builder.newer.detail"),
        reason: t("builder.newer.reason"),
        hidden: hiddenText(state),
      };
  }
  const since = timeText(state.lock.since);
  const { computer } = state.lock.builder;
  const person = shownName(state.lock.builder);
  const resume: LockStep = { action: "take", label: t("builder.steps.resume"), icon: HammerIcon };
  switch (state.kind) {
    case "mine":
      return {
        dot: "ok",
        chip: t("builder.you.chip"),
        short: t("builder.short.you"),
        title: t("builder.you.title"),
        detail: t("builder.you.detail", { time: since }),
        step: { action: "stop", label: t("builder.steps.stop"), icon: LockOpenIcon },
      };
    case "mine-other-window":
      return {
        dot: "ok",
        chip: t("builder.otherWindow.chip"),
        short: t("builder.short.you"),
        title: t("builder.otherWindow.chip"),
        detail: t("builder.otherWindow.reason"),
        reason: t("builder.otherWindow.reason"),
        step: { action: "take", label: t("builder.steps.here"), icon: AppWindowIcon },
      };
    case "mine-checking":
      return {
        dot: "busy",
        chip: t("builder.yourLast.chip"),
        short: t("builder.short.you"),
        title: t("builder.yourLast.title"),
        detail: t("builder.yourLast.detail", { computer }),
        reason: t("builder.yourLast.reason"),
        step: { ...resume, wait: time, waiting: t("builder.steps.resumeIn", { time }) },
      };
    case "mine-stopped":
      return {
        dot: "bad",
        chip: t("builder.yourLastStopped.chip"),
        short: t("builder.short.you"),
        title: t("builder.yourLastStopped.title"),
        detail: t("builder.yourLastStopped.detail", { computer }),
        reason: t("builder.yourLastStopped.reason"),
        step: resume,
      };
    case "theirs-alive":
      return {
        dot: "busy",
        chip: t("builder.other.chip", { person }),
        short: person,
        title: t("builder.other.title", { person }),
        detail: t("builder.other.detail", { computer, time: since }),
        reason: t("builder.other.reason", { person }),
      };
    case "theirs-checking":
      return {
        dot: "busy",
        chip: t("builder.other.chip", { person }),
        short: person,
        title: t("builder.other.title", { person }),
        detail: t("builder.other.detailQuiet", { computer }),
        reason: t("builder.other.reason", { person }),
        step: takeOverSoon,
      };
    case "theirs-stale":
      return {
        dot: "bad",
        chip: t("builder.other.chip", { person }),
        short: person,
        title: t("builder.otherStopped.title", { person }),
        detail: t("builder.otherStopped.detail", { computer }),
        reason: t("builder.otherStopped.reason", { person }),
        step: takeOver,
      };
  }
}

/** What of a module a newer Kinemate saved this one can't show, such as "Not shown: motion". Undefined when it shows all it knows of. */
export const hiddenText = ({ hidden }: NewerModule): string | undefined => (hidden.length > 0 ? t("builder.newer.hidden", { parts: listText(hidden.map((part) => t(`builder.newer.parts.${part}`))) }) : undefined);

/** Such as "1:05". */
function countdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
