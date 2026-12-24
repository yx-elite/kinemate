"use client";

import { type AiModel, AiModels, isClaude, KNOWN_MODELS, ProviderEntry, type ProviderKind } from "@kinemate/schema";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useStored, valueStore } from "@/lib/value-store";
import { kindOf, PROVIDERS, type ProviderId } from "./providers";

export type Entries = Partial<Record<ProviderId, ProviderEntry>>;

/** An AI the helper couldn't even ask about, as an entry that says why. */
function unreachable(kind: ProviderKind, message: string): ProviderEntry {
  return { kind, status: { state: "problem", kind, check: { step: "installed", ok: false, problem: "failed", message, fix: null } }, takesKey: false, keySaved: false };
}

const readEntry = (kind: ProviderKind) => api.get(`provider/status?kind=${kind}`, ProviderEntry).catch((error: Error) => unreachable(kind, error.message));

/**
 * Every AI on the list with its quiet status. Each is asked by itself, so one slow program never
 * holds up the others; an AI still on its way has no entry yet. `chosen` is the way you use now.
 * `refresh` asks them all again, such as after a test.
 */
export function useProviders(chosen: ProviderKind | null) {
  const [entries, setEntries] = useState<Entries>({});
  // Each refresh gets a number. An answer of one that a newer refresh, or another `chosen`, replaced is dropped.
  const newest = useRef(0);
  const refresh = useCallback(() => {
    const number = ++newest.current;
    return Promise.all(PROVIDERS.map(async ({ id }) => {
      const entry = await readEntry(kindOf(id, chosen));
      if (newest.current === number) setEntries((before) => ({ ...before, [id]: entry }));
    }));
  }, [chosen]);
  useEffect(() => void refresh(), [refresh]);
  return { entries, refresh };
}

/** The model lists, asked once a page load for each AI and shared by every screen. An empty or failed list is asked again next time. */
const listed = new Map<ProviderKind, Promise<AiModel[]>>();
/** How often the lists were forgotten, so a screen that shows one asks again. */
const forgotten = valueStore(0);

/** Called after anything that may have changed how an AI runs, such as a key or another account: it may offer other models now. */
export function forgetModels() {
  listed.clear();
  forgotten.put(forgotten.now() + 1);
}

/** The models Kinemate knows without asking: Claude's. */
const known = (kind: ProviderKind | null) => (kind === null || isClaude(kind) ? KNOWN_MODELS : []);

/**
 * The models an AI offers: `kind`'s, or with null, before an AI is chosen, Claude's. Until it answers,
 * or if it can't, the models Kinemate knows: Claude's own, and none for another AI. `asked` is true
 * once it answered or failed, so a screen can tell "still asking" from "has none to list".
 */
export function useModelList(kind: ProviderKind | null): { models: AiModel[]; asked: boolean } {
  const [answer, setAnswer] = useState<{ kind: ProviderKind | null; models: AiModel[] }>();
  const times = useStored(forgotten, (count) => count);
  useEffect(() => {
    let shown = true;
    const key = kind ?? "claude-code";
    let asked = listed.get(key);
    if (!asked) {
      asked = api.get(`ai/models?kind=${key}`, AiModels);
      listed.set(key, asked);
      asked.then((models) => models.length === 0 && listed.delete(key), () => listed.delete(key));
    }
    void asked.catch((): AiModel[] => []).then((models) => shown && setAnswer({ kind, models }));
    return () => {
      shown = false;
    };
  }, [kind, times]);
  const asked = answer?.kind === kind;
  return { models: asked && answer.models.length > 0 ? answer.models : known(kind), asked };
}

export const useModels = (kind: ProviderKind | null): AiModel[] => useModelList(kind).models;
