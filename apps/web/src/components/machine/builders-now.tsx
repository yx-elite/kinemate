"use client";

import { type CardBuilder, CardBuilders, shownName } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { useEffect } from "react";
import { ASK_EVERY } from "@/components/builder-state";
import { PersonAvatar } from "@/components/person-avatar";
import { DOTS } from "@/components/status-dot";
import { Tip } from "@/components/tip";
import { api } from "@/lib/api";
import { sharedMap } from "@/lib/shared-map";

const answers = sharedMap<CardBuilders>();
let lastJson: string | undefined;
let askedAt = -Infinity;
let inFlight = false;
let listeners = 0;
let timer: ReturnType<typeof setInterval> | undefined;

/** Asks who builds what, once for everything on the page that wants to know. A failed read keeps the builders shown; the next one tries again. */
function ask(): void {
  if (document.hidden || inFlight || performance.now() - askedAt <= ASK_EVERY / 2) return;
  inFlight = true;
  askedAt = performance.now();
  void api
    .get("workspaces", CardBuilders)
    .then(
      (found) => {
        const nextJson = JSON.stringify(found);
        if (nextJson === lastJson) return;
        lastJson = nextJson;
        answers.set("", found);
      },
      () => undefined,
    )
    .finally(() => {
      inFlight = false;
    });
}

function subscribe(): () => void {
  listeners++;
  if (listeners === 1) {
    ask();
    timer = setInterval(ask, ASK_EVERY);
    document.addEventListener("visibilitychange", ask);
  }
  return () => {
    listeners--;
    if (listeners === 0) {
      clearInterval(timer);
      timer = undefined;
      document.removeEventListener("visibilitychange", ask);
    }
  };
}

/** Who builds which module now, by workspace id, kept up to date by one shared poller while the page shows. Undefined until the first answer. */
export function useBuildersNow(): CardBuilders | undefined {
  useEffect(subscribe, []);
  return answers.useValue("");
}

/** The name of a builder: "You" for yourself. */
export const builderName = ({ mine, person }: Pick<CardBuilder, "mine" | "person">) => (mine ? t("machine.builder.you") : person ? shownName(person) : t("machine.builder.unknown"));

/** The face of a module's builder, with a dot: green while they build, red once their computer stopped answering. Screen readers hear who it is. */
export function BuilderFace({ builder, size = "size-5", className }: { builder: CardBuilder; size?: string; className?: string }) {
  const stopped = builder.state === "not-responding";
  const says = builder.mine ? t(stopped ? "machine.builder.youStopped" : "machine.builder.youBuild") : t(stopped ? "machine.builder.stopped" : "machine.builder.builds", { person: builderName(builder) });
  return (
    <Tip label={says}>
    <span role="img" aria-label={says} className={cn("relative flex shrink-0", className)}>
      <PersonAvatar person={builder.person} className={size} />
      <span className={cn("absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-(--face-edge,var(--km-surface))", DOTS[stopped ? "bad" : "ok"])} />
    </span>
    </Tip>
  );
}
