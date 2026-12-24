"use client";

import { ModuleSummary } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { api } from "@/lib/api";
import { importStep } from "@/lib/import-step";
import { windowId } from "@/lib/window-id";

/**
 * Makes a module and sends its STEP file there, in one go. A module that was made stays made (`made`), so trying again after
 * a failed upload sends the file to the same one. `sent` is how much of the file has gone, from 0 to 1. It stops with
 * `stop`, and when what asked for it leaves the page: then a module that was made but not opened joins the page's lists.
 */
export function useNewModule() {
  const id = useRef<string>(null);
  const [made, setMade] = useState(false);
  const [sent, setSent] = useState<number>();
  const sending = useRef<AbortController>(null);
  const stop = () => sending.current?.abort();
  const router = useRouter();
  const opened = useRef(false);
  const leave = useEffectEvent(() => {
    stop();
    if (id.current && !opened.current) router.refresh();
  });
  useEffect(() => () => leave(), []);

  /** Answers with the module's id, or nothing when it was stopped. */
  async function make(workspace: string, name: string, file: File | undefined): Promise<string | undefined> {
    const cancel = (sending.current = new AbortController());
    id.current ??= (await api.post(`workspaces/${workspace}/modules`, ModuleSummary, { name, window: windowId() })).id;
    if (cancel.signal.aborted) {
      router.refresh();
      return;
    }
    opened.current = !file;
    if (!file) return id.current;
    setMade(true);
    setSent(0);
    try {
      await importStep(workspace, id.current, file, { onProgress: setSent, signal: cancel.signal });
    } catch (failure) {
      if (cancel.signal.aborted) return;
      throw failure;
    } finally {
      setSent(undefined);
    }
    opened.current = true;
    return id.current;
  }

  /** The next module is another one. */
  const forget = () => {
    id.current = null;
    setMade(false);
  };
  return { make, made, sent, stop, forget };
}

/** What the main button says while a file goes to its module, or `idle` before that. */
export const sendingWords = (sent: number | undefined, idle: string) => (sent === undefined ? idle : sent < 1 ? t("machine.sending", { percent: Math.floor(sent * 100) }) : t("machine.opening"));
