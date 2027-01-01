"use client";

import { OpenedSample, Samples } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { useSavedChoices } from "@/components/saved-choices";
import { api } from "@/lib/api";
import { modelHref } from "@/lib/hrefs";

const ASK_EVERY_MS = 400;

/**
 * The sample machine the guide is on. `start` downloads it when it isn't here, makes a workspace from it and gives the
 * address of its machine. Leaving the page or closing the window that started it stops the download.
 */
export function useSample(open = true) {
  const { take } = useSavedChoices();
  const [samples, setSamples] = useState<Samples>();
  const [busy, setBusy] = useState<"downloading" | "opening">();
  const [error, setError] = useState<string>();
  const wanted = useRef(false);
  const read = useCallback(() => api.get("samples", Samples).then((now) => (setSamples(now), now)), []);
  useEffect(() => {
    if (open) read().catch(() => setSamples({ samples: [], offline: true }));
  }, [open, read]);
  const sample = samples?.samples.find((one) => one.guide);
  function cancel() {
    if (wanted.current && sample) void api.delete(`samples/${sample.id}`, {}).catch(() => {});
    wanted.current = false;
  }
  const leave = useEffectEvent(cancel);
  useEffect(() => () => leave(), []);

  async function start(onOpen: (href: string) => void, parent?: string) {
    if (!sample || wanted.current) return;
    wanted.current = true;
    setError(undefined);
    try {
      let now = sample;
      if (!now.here) {
        setBusy("downloading");
        await api.post(`samples/${sample.id}`, Samples, {});
        for (;;) {
          now = (await read()).samples.find((one) => one.id === sample.id) ?? now;
          if (!wanted.current) return;
          if (now.here) break;
          if (now.done === null) throw new Error(now.problem ?? t("errors.download.failed"));
          await new Promise((resolve) => setTimeout(resolve, ASK_EVERY_MS));
        }
      }
      setBusy("opening");
      const { workspaceId, moduleId, guide } = await api.post(`samples/${sample.id}/open`, OpenedSample, { ...(parent && { parent }) });
      if (guide) take({ guide });
      // Who shut the window meanwhile stays where they are. The workspace is made, and shows on Home.
      if (wanted.current) onOpen(modelHref(workspaceId, moduleId));
    } catch (failed) {
      setError(failed instanceof Error ? failed.message : t("errors.download.failed"));
    } finally {
      wanted.current = false;
      setBusy(undefined);
    }
  }
  return { sample, /** The Library has other machines too. */ more: (samples?.samples.length ?? 0) > 1, offline: samples?.offline === true || samples?.samples.length === 0, busy, error, start, cancel };
}
