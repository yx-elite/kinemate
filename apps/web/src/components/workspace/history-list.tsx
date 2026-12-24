"use client";

import { HISTORY_MOST, type HistoryEvent, HistoryList, type Person, shownName, type VersionList } from "@kinemate/schema";
import { dateText, t } from "@kinemate/words";
import Link from "next/link";
import { type ReactElement, useEffect, useEffectEvent, useRef, useState } from "react";
import { useBuilder } from "@/components/builder-state";
import { PersonAvatar } from "@/components/person-avatar";
import { SectionCard } from "@/components/section-card";
import { Button } from "@/components/ui/button";
import { useNewestAnswer } from "@/hooks/use-newest-answer";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { api } from "@/lib/api";
import { drawn } from "@/lib/drawn";
import { modelHref, moduleApi, viewingHref } from "@/lib/hrefs";
import { onVersionsChanged } from "@/lib/module-signals";
import { byDay, howLong, stretchText, timeText } from "@/lib/when";
import { type HistoryRow, joinSessions } from "./sessions";

/** How many events the list shows at first, and how many more each "Show more" adds. */
const PAGE = 50;
/** A day and a time to the second, such as "12/24/2026, 1:54:32 PM". */
const WHOLE = { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" } as const;

/**
 * The module's history: its newest `limit` events, newest first, and how many there are in all.
 * Undefined until the first read. It reads again when a version is saved, restored or deleted on
 * this page, when the builder changed the module while you watch, when the lock changes hands, when the tab comes back, and when `limit` grows. A change
 * of hands also runs `onLock`: a teammate may have saved a version before they stopped.
 */
function useHistory(workspaceId: string, moduleId: string, limit: number, onLock: () => void): HistoryList | undefined {
  const { view } = useBuilder();
  const [list, read] = useNewestAnswer(() => api.get(`${moduleApi(workspaceId, moduleId, "history")}?limit=${limit}`, HistoryList));
  useReadWhileShown(read);
  const again = useEffectEvent(() => void read());
  const lockChanged = useEffectEvent(onLock);
  useEffect(() => onVersionsChanged(again), []);
  // Who builds is asked every few seconds: a change there is an event, here or on another computer.
  const lock = view && `${view.kind} ${view.title}`;
  const lockSeen = useRef(lock);
  useEffect(() => {
    // The first one seen needs no read: the screen just read as it showed.
    if (!lock || lockSeen.current === lock) return;
    const first = !lockSeen.current;
    lockSeen.current = lock;
    if (first) return;
    again();
    lockChanged();
  }, [lock]);
  useEffect(() => {
    if (limit > PAGE) again();
  }, [limit]);
  return list;
}

/**
 * The History card of the Versions page: who built and for how long, took over, saved, restored and deleted,
 * newest first and split by day. It shows the newest 50, and "Show more" asks for 50 more. A version
 * in a row leads to viewing it on the 3D stage while it is still in `versions`.
 */
export function HistoryCard({ workspaceId, moduleId, versions, readVersions }: { workspaceId: string; moduleId: string; versions: VersionList | undefined; readVersions: () => void }) {
  const [limit, setLimit] = useState(PAGE);
  const list = useHistory(workspaceId, moduleId, limit, readVersions);
  const kept = new Set(versions?.versions.map((version) => version.id));
  const twoComputers = peopleOnTwoComputers(list?.events ?? []);
  const version = (id: string | undefined) => {
    if (!id) return t("versions.history.unknownVersion");
    if (!kept.has(id)) return <span className="text-[13px] tabular-nums">{id}</span>;
    return (
      <Link href={viewingHref(modelHref(workspaceId, moduleId), { version: id })} title={t("versions.viewOne", { version: id })} className="text-[13px] font-medium underline decoration-border underline-offset-3 hover:decoration-current tabular-nums">
        {id}
      </Link>
    );
  };
  return (
    <SectionCard titleId="history-title" title={t("versions.history.title")} description={t("versions.history.about")}>
      {list &&
        (list.events.length === 0 ? (
          <div className="flex flex-col items-center gap-1 px-card py-10 text-center">
            <h3 className="text-sm font-medium">{t("versions.history.none")}</h3>
            <p className="max-w-[46ch] text-sm text-pretty text-muted-foreground">{t("versions.history.noneAbout")}</p>
          </div>
        ) : (
          <>
            <div className="divide-y divide-border/50">
              {byDay(joinSessions(list.events), (event) => event.at).map(({ day, items }) => (
                <section key={day} aria-label={day} className="pt-1.5 pb-1.5">
                  <h3 className="flex h-7 items-center px-4 text-xs font-medium text-muted-foreground">{day}</h3>
                  <ul aria-label={t("versions.history.day", { day })}>
                    {items.map((event) => (
                      <li key={event.id} className="flex items-start gap-3 px-4 py-1.5">
                        <PersonAvatar person={event.by} className="size-6" />
                        <p className="min-w-0 flex-1 py-0.5 text-sm leading-5 text-pretty">
                          {whatHappened(event, <span className="font-medium">{shownName(event.by)}</span>, version)}
                          {(ABOUT_THE_LOCK.has(event.kind) || event.since || twoComputers.has(event.by.user)) && (
                            // On a phone the computer gets its own short line, so the sentence never breaks round it.
                            <span className="whitespace-nowrap text-muted-foreground max-sm:block max-sm:text-xs">
                              <span className="max-sm:hidden"> · </span>
                              {t("versions.history.onComputer", { computer: event.by.computer })}
                            </span>
                          )}
                        </p>
                        <time dateTime={event.at} title={dateText(event.at, WHOLE)} className="shrink-0 py-0.5 text-xs leading-5 text-muted-foreground tabular-nums">
                          {event.since ? stretchText(event.since, event.at) : timeText(event.at)}
                        </time>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            {list.total > list.events.length && (
              <div className="flex items-center justify-between gap-3 border-t border-border/50 py-1.5 pr-4 pl-1.5">
                {/* Gone once everything was asked for: a file that can't be read is counted, but never shows. */}
                {limit < Math.min(list.total, HISTORY_MOST) ? (
                  <Button variant="quiet" size="sm" onClick={() => setLimit(Math.min(limit + PAGE, HISTORY_MOST))}>
                    {t("versions.history.more")}
                  </Button>
                ) : (
                  <span />
                )}
                <p className="text-xs text-muted-foreground tabular-nums">{t("versions.history.shown", { shown: list.events.length, total: list.total })}</p>
              </div>
            )}
          </>
        ))}
    </SectionCard>
  );
}

/** The events that say where the lock is held: their rows always name the computer. */
const ABOUT_THE_LOCK = new Set<HistoryEvent["kind"]>(["build", "take-over"]);

/** The people seen on more than one computer. Their rows name the computer, because it differs. */
function peopleOnTwoComputers(events: readonly HistoryEvent[]): Set<string> {
  const computers = new Map<string, string>();
  const two = new Set<string>();
  for (const { by } of events) {
    const first = computers.get(by.user) ?? by.computer;
    computers.set(by.user, first);
    if (first !== by.computer) two.add(by.user);
  }
  return two;
}

/** Whose lock a take-over took: their name, or the computer when it was the same person's own. */
const takenFrom = (by: Person, from: Person) => (from.user === by.user ? from.computer : shownName(from));

/** What someone did, in a sentence. `person` is their name as it shows, and `version` writes a version's number. */
function whatHappened(event: HistoryRow, person: ReactElement, version: (id: string | undefined) => string | ReactElement): ReactElement {
  switch (event.kind) {
    case "build":
      return drawn("versions.history.started", { person });
    case "stop":
      return event.since ? drawn("versions.history.built", { person, time: howLong(event.since, event.at) }) : drawn("versions.history.stopped", { person });
    case "take-over":
      return event.from ? drawn("versions.history.tookOverFrom", { person, from: takenFrom(event.by, event.from) }) : drawn("versions.history.tookOver", { person });
    case "save":
      return drawn("versions.history.saved", { person, version: version(event.version) });
    case "delete-version":
      return drawn("versions.history.deleted", { person, version: version(event.version) });
    case "restore":
      return event.before
        ? drawn("versions.history.restoredKept", { person, version: version(event.version), before: version(event.before) })
        : drawn("versions.history.restored", { person, version: version(event.version) });
  }
}
