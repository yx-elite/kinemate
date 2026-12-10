import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/lib/api";
import { windowId } from "@/lib/window-id";
import type { LookState } from "./look-panel";

/** How long after the last change a choice is saved, in ms: a slider you drag saves once, when you stop. */
const SAVE_AFTER = 400;

const same = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);

/**
 * One group of choices for how the module shows, such as its light, and a way to change it. `name`
 * is the group's key in look.json. In the window that builds (`canSave`), a change is saved to
 * `path` for everyone shortly after. In any other window it is only tried: it shows here, is never
 * saved, and `reset` brings back the saved choices.
 */
export function useChoice<T extends object>(path: string, name: "light" | "quality" | "background", saved: T | undefined, canSave: boolean) {
  const [chosen, setChosen] = useState<T>(saved ?? ({} as T));
  /** What the module's file holds, as far as this window knows. */
  const [kept, setKept] = useState<T>(saved ?? ({} as T));
  /** How many saves are waiting or on their way. */
  const [saving, setSaving] = useState(0);
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; send: () => void }>(undefined);

  function change(next: T) {
    setChosen(next);
    if (!canSave) return;
    if (waiting.current) clearTimeout(waiting.current.timer);
    else setSaving((count) => count + 1);
    const send = () => {
      waiting.current = undefined;
      api
        .post(path, z.unknown(), { window: windowId(), [name]: Object.keys(next).length ? next : null })
        .then(
          () => setKept(next),
          (failure: Error) => toast.error(failure.message),
        )
        .finally(() => setSaving((count) => count - 1));
    };
    waiting.current = { timer: setTimeout(send, SAVE_AFTER), send };
  }

  // Leaving the page right after a change still saves it.
  useEffect(
    () => () => {
      if (!waiting.current) return;
      clearTimeout(waiting.current.timer);
      waiting.current.send();
    },
    [],
  );

  const state: LookState = saving > 0 ? "saving" : same(chosen, kept) ? "saved" : "trying";
  return { chosen, change, state, reset: () => setChosen(kept) };
}
