"use client";

import { t } from "@kinemate/words";
import { ActionButton } from "@/components/action-button";
import { SparklesIcon } from "@/components/icons/sparkles";

/** The button in the stage's top bar that opens and closes the chat with Kinora on a phone, where there is no dock. */
export function ChatButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <ActionButton icon={SparklesIcon} variant="raised" aria-pressed={open} onClick={onToggle}>
      {t("chat.title")}
    </ActionButton>
  );
}
