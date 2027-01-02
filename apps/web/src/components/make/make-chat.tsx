"use client";

import { numberText, t } from "@kinemate/words";
import { PanelHead } from "@/components/model/panel";
import { CARD_TITLE } from "@/components/model/stage-card";
import { allAsked, chatOf } from "@/components/motion/chat-items";
import { ChatSteps, Thinking, WorkingMark } from "@/components/motion/chat-steps";
import { ChatScroll } from "@/components/motion/motion-panel";
import { MakeBox, useDraft } from "./make-box";
import type { Talk } from "./use-talk";

/** The chat beside the machine: what you asked, what Kinora says and asks, and what goes on right now. `hint` says what you can do next, and `place` where the work is in the whole. */
export function MakeChat({ talk, state, canEdit, hint, place, thought, names }: { talk: Talk; state: NonNullable<Talk["state"]>; canEdit: boolean; names: readonly string[]; hint: string | null; place: string; /** What her program says of her thoughts right now. */ thought: string | null }) {
  const chat = chatOf(state.chat);
  const draft = useDraft();
  const last = chat.items.at(-1);
  // A row that runs says it all. Without one the page says itself what goes on.
  const waits = state.running && (allAsked(chat).length > 0 || (last?.kind === "tool" && last.state === "running"));
  const usd = state.usage.reduce((sum, { usd }) => sum + usd, 0);
  return (
    <div className="flex min-h-0 flex-auto flex-col">
      <PanelHead>
        <h2 className={CARD_TITLE}>{t("chat.title")}</h2>
        {state.running && <WorkingMark />}
        <span className="flex-1" />
        {state.running && <span className="pr-1.5 text-(length:--fs-row) text-muted-foreground tabular-nums">{place}</span>}
      </PanelHead>
      <ChatScroll stick>
        <ChatSteps items={chat.items} live={canEdit && state.running} startedAt={state.startedAt ? Date.parse(state.startedAt) : undefined} onAnswer={talk.answer} onPermit={async () => undefined} focus={null} onTool={() => undefined} proposals={undefined} shown={null} onShow={() => undefined} />
        {state.running && !waits && (
          <div role="status">
            <Thinking key={place} words={state.now ?? t("chat.status.thinking")} from={state.thinking ? Date.parse(state.thinking.since) : undefined} />
          </div>
        )}
        {state.running && thought && <p className="arrive pr-1.5 pb-1 pl-7.5 text-(length:--fs-row) leading-4.5 text-muted-foreground">{thought}</p>}
        {!state.running && hint && <p className="px-1.5 pt-1 text-(length:--fs-name) text-muted-foreground">{hint}</p>}
        {state.error && (
          <p role="alert" className="px-1.5 pt-1 text-(length:--fs-name) text-destructive">
            {state.error}
          </p>
        )}
      </ChatScroll>
      <div className="shrink-0 px-2 pb-1">
        <MakeBox draft={draft} names={names} options={state.options} busy={state.running} disabled={!canEdit} placeholder={t("make.chat.change")} onOptions={talk.setOptions} onSend={talk.say} onStop={talk.stop} />
      </div>
      <p className="flex h-7 shrink-0 items-center px-3.5 text-(length:--fs-note) text-muted-foreground tabular-nums">{state.seconds > 0 && t("make.chat.cost", { time: minutes(state.seconds), tokens: thousands(state.usage.reduce((sum, one) => sum + one.in + one.out + one.cacheRead + one.cacheWrite, 0)), usd: numberText(usd, 2, { minimumFractionDigits: 2 }) })}</p>
    </div>
  );
}

const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const thousands = (tokens: number) => `${numberText(tokens / 1000, 0)}k`;
