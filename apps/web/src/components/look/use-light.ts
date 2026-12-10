import type { Light } from "@kinemate/schema";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/lib/api";
import { windowId } from "@/lib/window-id";
import type { LookState } from "./look-panel";

/** How long after the last change the light is saved, in ms: a slider you drag saves once, when you stop. */
const SAVE_AFTER = 400;

const same = (a: Light, b: Light) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The light on the stage, and a way to change it. In the window that builds (`canSave`), a change
 * is saved to `path` for everyone shortly after. In any other window it is only tried: it shows
 * here, is never saved, and `reset` brings back the saved light.
 */
export function useLight(path: string, saved: Light | undefined, canSave: boolean) {
  const [light, setLight] = useState<Light>(saved ?? {});
  /** What the module's file holds, as far as this window knows. */
  const [kept, setKept] = useState<Light>(saved ?? {});
  /** How many saves are waiting or on their way. */
  const [saving, setSaving] = useState(0);
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; send: () => void }>(undefined);

  function change(next: Light) {
    setLight(next);
    if (!canSave) return;
    if (waiting.current) clearTimeout(waiting.current.timer);
    else setSaving((count) => count + 1);
    const send = () => {
      waiting.current = undefined;
      api
        .post(path, z.unknown(), { window: windowId(), light: Object.keys(next).length ? next : null })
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

  const state: LookState = saving > 0 ? "saving" : same(light, kept) ? "saved" : "trying";
  return { light, change, state, reset: () => setLight(kept) };
}
