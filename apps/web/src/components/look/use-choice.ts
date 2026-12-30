import { type LookFile, sameContents } from "@kinemate/schema";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/lib/api";
import { windowId } from "@/lib/window-id";
import type { History } from "@/components/model/use-history";
import { useLandsBeforeVersion } from "@/hooks/use-lands-before-version";
import { same, useOwnSaves } from "@/hooks/use-new-saved";
import { useUnsent } from "@/hooks/use-unsent";
import type { LookState } from "./parts";

/** How long after the last change a choice is saved, in ms: a slider you drag saves once, when you stop. */
const SAVE_AFTER = 400;

/** Where a page saves the look: the route, and the module's last switch when the page read it (`switchMark`), so a save from before another one is refused. */
export type LookApi = { path: string; on?: string };

/**
 * One group of choices for how the module shows, such as its light, and a way to change it. `name`
 * is the group's key in look.json. In the window that builds (`canSave`), a change is saved for
 * everyone shortly after, and goes back when that fails. In any other window it is only
 * tried: it shows here, is never saved, and goes back to the saved choices with `reset`, or once this
 * window builds. Each change goes into `history`, so you can undo it.
 * When the builder saves a new choice while you watch, it shows here too, unless you tried one of
 * your own: that stays until `reset`, which then brings back the new one, also when the builder
 * saved the same meanwhile. A switch of the whole module, such as a rewind, shows what it brought at once. `onStep` hears of each undo and redo of the group, with what it was and is now.
 */
export function useChoice<T extends object>({ path, on }: LookApi, name: Exclude<keyof LookFile, "format" | "fasteners">, saved: T | undefined, canSave: boolean, history: History, onStep?: (was: T, now: T) => void) {
  const [chosen, setChosen] = useState<T>(saved ?? ({} as T));
  /** The choice as it is now, also between two changes that come before the page draws again: each starts from the one before. */
  const newest = useRef(chosen);
  useEffect(() => {
    newest.current = chosen;
  }, [chosen]);
  /** What the module's file holds, as far as this window knows. */
  const [kept, setKept] = useState<T>(saved ?? ({} as T));
  /** Whether you tried a choice of your own while someone else builds. Reset ends it, and building here does. */
  const [trying, setTrying] = useState(false);
  const own = useOwnSaves<T>(canSave, on);
  /** How many saves are waiting or on their way. */
  const [saving, setSaving] = useState(0);
  /** The saved choice the page was sent last. */
  const [sent, setSent] = useState(saved);
  /** Whether someone else saved another choice under the one that stays here. */
  const [behind, setBehind] = useState(false);
  if (own.switched) {
    setSent(saved);
    setChosen(saved ?? ({} as T));
    setKept(saved ?? ({} as T));
  } else if (sent !== saved) {
    setSent(saved);
    const next = saved ?? ({} as T);
    // While you build, the same as last time was read before your own save.
    if (!own.isOld(next) && !sameContents(next, kept) && !(canSave && same(sent, saved))) {
      // A change of the builder's own still on its way stays too: the file isn't there yet.
      if (!trying && same(chosen, kept)) {
        setChosen(next);
        history.forget(name);
      } else if (saving === 0) setBehind(true);
      setKept(next);
    }
  }
  // While you only try a choice, you can step through what you tried. Once you build, a step would save it over theirs.
  if (behind && canSave) {
    setBehind(false);
    history.forget(name);
  }
  if (trying && canSave) setTrying(false);
  /** Goes back to what is saved. Undo hears of it, or it would step to a choice that was never saved. */
  const goBack = () => {
    setChosen(kept);
    history.found(name, kept);
  };
  // Not saved, not on its way there and not only tried: the choice was refused, or you tried it before you built.
  if (!trying && saving === 0 && !same(chosen, kept)) goBack();
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; send: () => void }>(undefined);
  /** The last save on its way: each save waits for the one before, so the file ends with the last change. */
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const unsent = useUnsent(path);

  /** Shows `next`, and saves it in the window that builds. A window that doesn't build only tries it, for itself. */
  function put(next: T) {
    newest.current = next;
    setChosen(next);
    if (!canSave) return setTrying(true);
    if (waiting.current) clearTimeout(waiting.current.timer);
    else setSaving((count) => count + 1);
    const body = { window: windowId(), on, [name]: Object.keys(next).length ? next : null };
    unsent.holds(body);
    const send = () => {
      waiting.current = undefined;
      sending.current = sending.current
        .then(() => {
          unsent.starts(body);
          return api.post(path, z.unknown(), body);
        })
        .then(
          () => {
            setKept(next);
            own.landed(kept, next);
          },
          (failure: Error) => toast.error(failure.message),
        )
        .finally(() => setSaving((count) => count - 1));
    };
    waiting.current = { timer: setTimeout(send, SAVE_AFTER), send };
  }

  /** Changes the choice to `next`. An `alone` change, such as a shot you add, is one undo step of its own, however quick the next one. */
  function change(next: T, alone = false) {
    history.record(name, newest.current, next, { alone, personal: !canSave });
    put(next);
  }

  /** Changes the choice to `next` as another one changed, such as the tour's cameras with the motion. It is no undo step: to undo the other changes it back the same way. */
  function changeAlong(next: T) {
    put(next);
    history.found(name, next);
  }

  // Undo and redo put a choice back the same way, without counting as a change.
  useEffect(() =>
    history.follow(name, (value) => {
      onStep?.(newest.current, value as T);
      put(value as T);
    }),
  );

  /** Saves a change that waits, now. */
  const sendNow = () => {
    if (!waiting.current) return;
    clearTimeout(waiting.current.timer);
    waiting.current.send();
  };
  // Leaving the page right after a change still saves it, and so does saving a version.
  useEffect(() => sendNow, []);
  useLandsBeforeVersion(() => {
    sendNow();
    return sending.current;
  });

  const state: LookState = saving > 0 ? "saving" : same(chosen, kept) ? "saved" : "trying";
  const reset = () => {
    goBack();
    setTrying(false);
  };
  return { chosen, newest: () => newest.current, change, changeAlong, state, reset };
}
