"use client";

import { AppSettings, type ProviderKind, type RunModel, type SettingsChange } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { usePathname } from "next/navigation";
import { createContext, type ReactNode, useContext, useEffect, useEffectEvent, useState } from "react";
import { useNewSaved } from "@/hooks/use-new-saved";
import { useSavedSetting } from "@/hooks/use-saved-setting";
import { api } from "@/lib/api";

/**
 * What you chose that more than one page shows, or that must be right when you come back to its page, saved in
 * settings.json on this computer: the theme, the Display card's switches for the 3D view, where its panels stand,
 * what you last chose in the Share window, what you pinned, the model Kinora runs on with each AI, whether it asks
 * before it changes the motion, where a run stops, whose bought parts she takes, and how far you are in the guide.
 */
type Kept = Pick<
  AppSettings,
  "theme" | "seeThrough" | "floorGrid" | "counters" | "motionArrows" | "arrowSize" | "motionLabels" | "panels" | "textSize" | "share" | "video" | "models" | "pinned" | "askBeforeChange" | "spendingLimitUsd" | "spendingLimitOn" | "guide" | "suppliers"
>;
/** The same on the page, with an entry for each pin, so one that isn't saved never takes another with it. */
export type Choices = Omit<Kept, "pinned"> & { pinned: Record<string, boolean> };

const choicesOf = ({ pinned, ...kept }: Kept): Choices => ({ ...kept, pinned: Object.fromEntries(pinned.map((id) => [id, true])) });

type Saved = {
  choices: Choices;
  /** Shows a change at once and saves it. Ends once the save did, and says why when it was put back. */
  choose: (change: Partial<Choices>, sent?: SettingsChange) => Promise<string | undefined>;
  chooseModel: (kind: ProviderKind, model: RunModel) => void;
  /** Takes what a page was just sent with, but never over a save on its way. */
  take: (sent: Partial<Choices>) => void;
  /** Why the last change of a choice was not saved, until you change it again or go to another page. */
  errors: Partial<Record<keyof Choices, string>>;
  /** The AI you use now, or null before one is set up. Settings changes it, not a choice here. */
  provider: ProviderKind | null;
};

const SavedContext = createContext<Saved | null>(null);

/** `data-solid` on <html> makes every see-through surface solid. The page is sent with it set (`layout.tsx`). */
function showSolid(solid: boolean) {
  if (solid) document.documentElement.dataset.solid = "";
  else delete document.documentElement.dataset.solid;
}

/**
 * Holds your choices for the whole app, from the settings the page was sent with, and what is new in
 * them each time it is sent again. A choice shows at once and is saved. Saves go one after another; a
 * failed one puts that choice back to the one last saved and says why.
 */
export function SavedChoices({ saved, provider, children }: { saved: Kept; provider: ProviderKind | null; children: ReactNode }) {
  const [choices, setChoices] = useState(() => choicesOf(saved));
  const { change, take } = useSavedSetting<Choices, SettingsChange>(choices, setChoices, (change) => api.post("settings", AppSettings, change), ["models", "pinned", "suppliers"]);
  useNewSaved(saved, (before) => take(choicesOf(saved), choicesOf(before)));

  const [errors, setErrors] = useState<Saved["errors"]>({});
  useNewSaved(usePathname(), () => setErrors({}));
  const choose: Saved["choose"] = async (made, sent) => {
    const say = (why?: string) => setErrors((now) => ({ ...now, ...Object.fromEntries(Object.keys(made).map((name) => [name, why])) }));
    say();
    const why = await change(made, sent);
    if (why !== undefined) say(why);
    return why;
  };

  // Surfaces turn solid with the choice, and back when a failed save puts it back.
  useEffect(() => showSolid(!choices.seeThrough), [choices.seeThrough]);
  useEffect(() => void (document.documentElement.dataset.text = choices.textSize), [choices.textSize]);

  // Only the one AI's model is sent: the helper keeps the others as saved, also those another window changed.
  const chooseModel = (kind: ProviderKind, model: RunModel) => void choose({ models: { [kind]: model } });

  // A page is sent with some of the choices only, and says nothing of the others: those stay.
  const takeSome: Saved["take"] = (sent) => take(sent, Object.fromEntries(Object.entries(choices).filter(([name]) => name in sent)));

  return <SavedContext value={{ choices, choose, chooseModel, take: takeSome, errors, provider }}>{children}</SavedContext>;
}

export function useSavedChoices(): Saved {
  const saved = useContext(SavedContext);
  if (!saved) throw new Error("useSavedChoices needs <SavedChoices> above it");
  return saved;
}

/**
 * `useSavedChoices` for a page that was itself sent with some of the choices (`sent`): they are newer than what this
 * window holds when you changed them in another one.
 */
export function useSentChoices(sent: Partial<Choices>): Saved {
  const saved = useSavedChoices();
  const take = useEffectEvent(() => saved.take(sent));
  const key = JSON.stringify(sent);
  useEffect(() => take(), [key]);
  return saved;
}

/** What to say under a choice that was not saved, from its entry in `errors`. */
export const notSaved = (why: string | undefined) => why && t("common.notSaved", { why });
