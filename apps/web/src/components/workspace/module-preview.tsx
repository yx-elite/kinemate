"use client";

import { backedBy, type MotionFile, type RevisionRow, type SavedMotion, timing } from "@kinemate/schema";
import { backdropOf, type PreviewState } from "@kinemate/viewer";
import { t, numberText } from "@kinemate/words";
import dynamic from "next/dynamic";
import Link from "next/link";
import { type RefObject, useRef, useState } from "react";
import { cn } from "cn";
import { ActionLink } from "@/components/action-button";
import { useBuilder } from "@/components/builder-state";
import { BoxIcon } from "@/components/icons/box";
import { RouteIcon } from "@/components/icons/route";
import type { Shown } from "@/components/machine/live-machine";
import { CycleList, useShownCycle } from "@/components/machine/cycle-list";
import { BlankCycle, type ClockHandle, MiniCycle } from "@/components/machine/mini-cycle";
import { isProcessed, type Processed, shownOf } from "@/components/machine/processed";
import { PersonAvatar } from "@/components/person-avatar";
import { StatusDot } from "@/components/status-dot";
import { StepSlot } from "@/components/step-slot";
import { Tag } from "@/components/tag";
import { useBox } from "@/hooks/use-box";
import { useDark } from "@/hooks/use-dark";
import { compareHref, modelHref, motionHref } from "@/lib/hrefs";
import { moversOf, seconds, sizeText } from "@/lib/module-facts";
import { waitingFile } from "@/lib/waiting-file";
import { madeBy } from "./record-row";
import type { StepImporter } from "./source-files";

/** The 3D view loads on the client only once a processed machine is shown. */
const LiveMachine = dynamic(() => import("@/components/machine/live-machine").then((found) => found.LiveMachine), { ssr: false });

/**
 * The top of the Overview: the revision the module is on (`shownOf`) on a wide stage, running its cycle, with its file, its numbers and
 * its cycle on a frosted card at its right. The whole stage is one link that opens that revision on the Model page. The link always
 * names the revision: this page's list can be a moment old, such as right after an import, and the Model
 * page would then open a newer revision than the one shown here. Before any revision is
 * processed, it is an empty place that says what will show there, and takes the module's first
 * STEP file. The machine shows in the light and on the background its builder chose, or in the plain studio it has on every page.
 */
export function ModulePreview({
  workspaceId,
  moduleId,
  revisions,
  importer,
  look,
  motion,
  shots,
  motionHidden,
}: {
  workspaceId: string;
  moduleId: string;
  revisions: RevisionRow[] | undefined;
  importer: RefObject<StepImporter | null>;
  look: Shown;
  motion: SavedMotion | null;
  /** How many shots the tour of each cycle has, by its id, when someone made one. */
  shots: Readonly<Record<string, number>>;
  /** It has a motion, but only a newer Kinemate can read it. */
  motionHidden: boolean;
}) {
  const shown = revisions && shownOf(revisions);
  if (!shown) {
    const newest = revisions?.[0];
    if (revisions && !newest) return <ImportSlot importer={importer} />;
    return (
      <div role="status" className={cn(FRAME, "slot grid place-items-center p-card text-center text-sm text-muted-foreground")}>
        {newest && t("workspace.overview.notReady", { revision: newest.id })}
      </div>
    );
  }
  const waiting = waitingFile(revisions, shown.id);
  return <Stage workspaceId={workspaceId} moduleId={moduleId} revision={shown} waiting={waiting && isProcessed(waiting) ? waiting.id : null} look={look} motion={motion} shots={shots} motionHidden={motionHidden} />;
}

/** The stage's height, shared with the empty place so the page doesn't jump when the model arrives. It grows with the card on it, in a language with longer words. */
const FRAME = "h-80 w-full @3xl:h-auto @3xl:min-h-[clamp(500px,54vh,600px)]";
/** The machine and its card, in one place from this width on. */
const TOGETHER = "@3xl:[grid-area:1/1]";

/**
 * The empty place of a module with no STEP file. The builder drops a file on it, or clicks it to
 * choose one. Anyone else only reads that nothing is here yet.
 */
function ImportSlot({ importer }: { importer: RefObject<StepImporter | null> }) {
  const { canEdit } = useBuilder();
  const words = canEdit
    ? { title: t("workspace.overview.dropTitle"), detail: t("workspace.overview.dropDetail") }
    : { title: t("workspace.overview.noMachine"), detail: t("workspace.overview.noMachineDetail") };
  return (
    <StepSlot
      {...words}
      label={canEdit ? t("workspace.overview.dropLabel") : undefined}
      disabled={!canEdit}
      onFile={(file) => importer.current?.importFile(file)}
      onPick={() => importer.current?.pick()}
      className={FRAME}
    />
  );
}

/** From this width of the stage its card floats on it, beside the machine, else it stands under it. The same as `@3xl` in the classes. */
const BESIDE = 768;
/** How far the card stands from the stage's edges, in pixels. */
const GAP = 12;

function Stage({ workspaceId, moduleId, revision, waiting, look, motion: saved, shots, motionHidden }: { workspaceId: string; moduleId: string; revision: Processed; /** A newer STEP file that is ready to compare. */ waiting: string | null; look: Shown; motion: SavedMotion | null; shots: Readonly<Record<string, number>>; motionHidden: boolean }) {
  const { shown: cycle, linked, ...cycles } = useShownCycle(saved);
  const [state, setState] = useState<PreviewState>("loading");
  const [paused, setPaused] = useState(false);
  const [runs, setRuns] = useState(false);
  const dark = useDark();
  const backdrop = backdropOf(look.background, dark);
  // Nobody chose a background: the machine stands in the plain studio, as on its tile.
  const plain = backedBy(look.background).backdrop === "page";
  const stage = useRef<HTMLElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [stageBox, cardBox] = [useBox(stage), useBox(card)];
  const covered = stageBox && cardBox && stageBox.width >= BESIDE ? { right: cardBox.width + GAP } : undefined;
  const clock = useRef<ClockHandle>(null);
  return (
    <article ref={stage} className="studio [--studio-corner:var(--radius-xl)] @3xl:grid @3xl:grid-cols-[minmax(0,1fr)]">
      {!plain && <div aria-hidden style={backdrop.style} className="stage absolute inset-0" />}
      <Link href={modelHref(workspaceId, moduleId, revision.id)} aria-label={t("workspace.overview.openOne", { revision: revision.id })} className="covers" />
      <div className={cn(FRAME, TOGETHER, "relative")}>
        {stageBox && (
          <LiveMachine
            workspaceId={workspaceId}
            moduleId={moduleId}
            revision={revision}
            look={look}
            motion={cycle}
            dark={plain ? dark : backdrop.dark}
            around={plain ? undefined : backdrop}
            covered={covered}
            paused={paused}
            onLive={setRuns}
            label={t("workspace.overview.preview", { revision: revision.id })}
            onState={setState}
            onTime={(at) => clock.current?.(at)}
            className="absolute inset-0"
          />
        )}
        {state !== "ready" && (
          <p role="status" className="absolute inset-0 grid place-items-center p-card text-center text-sm text-muted-foreground">
            {state === "failed" && t("workspace.overview.previewFailed")}
          </p>
        )}
      </div>
      {/* On a light page the card is dark over a dark background, as in the 3D workspace. Over a light one on a dark page it lets less through. */}
      <div
        ref={card}
        className={cn(
          "live-note relative z-[2] flex flex-col gap-4 p-4 [--note-corner:0px] @3xl:m-3 @3xl:w-[308px] @3xl:justify-self-end @3xl:[--note-corner:var(--radius-xl)]",
          TOGETHER,
          !plain && !dark && backdrop.dark && "dark-island",
          !plain && dark && !backdrop.dark && "[--note:88%]",
        )}
      >
        <FileLine revision={revision} />
        <Facts label={t("workspace.overview.modelFacts")} facts={[...machineFacts(revision), ...(waiting ? [{ name: t("compare.ready.name"), value: t("compare.ready.value", { revision: waiting }), href: compareHref(workspaceId, moduleId) }] : [])]} />
        <div className="mt-auto flex flex-col gap-3">
          <CycleList {...cycles} className="-mx-2" />
          <Facts label={t("workspace.overview.motionFacts")} facts={motionFacts(cycle, shots[cycles.chosen ?? ""] ?? 0)} />
          {cycle ? <MiniCycle motion={cycle} ref={clock} words short runs={runs} paused={paused} onPause={setPaused} /> : <BlankCycle hidden={motionHidden} />}
          <div className="mt-1 flex flex-wrap gap-2 *:flex-1">
            <ActionLink data-guide="page-model" icon={BoxIcon} href={modelHref(workspaceId, moduleId)}>
              {t("workspace.openIn3d")}
            </ActionLink>
            {/* This page is where a module gets its motion too, so the way there is always open. */}
            <ActionLink data-guide="page-motion" icon={RouteIcon} variant="raised" href={motionHref(workspaceId, moduleId, linked)}>
              {t(cycles.cycles.some(({ seconds }) => seconds > 0) || motionHidden ? "pages.motion" : "workspace.overview.addMotion")}
            </ActionLink>
          </div>
        </div>
      </div>
    </article>
  );
}

/** Which file the machine is from, who processed it and when: the last two the page says nowhere else. */
function FileLine({ revision: { id, fileName, model } }: { revision: Processed }) {
  return (
    <div className="flex items-start gap-2.5">
      <Tag className="mt-px">{id}</Tag>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p data-says={fileName} className="line-clamp-2 text-[13px] leading-[18px] font-medium wrap-anywhere">
          {fileName}
        </p>
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <PersonAvatar person={model.madeBy} className="size-4.5" />
          <span className="truncate">{madeBy(model.madeBy, model.madeAt)}</span>
        </p>
      </div>
    </div>
  );
}

type Fact = { name: string; value: string; /** Quieter words after the value. */ also?: string; hint?: string; /** Something waits for you there: the value leads to it, with a dot before it. */ href?: string };

/** What the machine is: its parts, its size and the program that drew it. */
function machineFacts({ parts, model, program }: Processed): Fact[] {
  return [
    { name: t("machine.facts.parts"), value: numberText(parts.placed), also: t("machine.facts.different", { count: model.shapes }), hint: parts.skipped > 0 ? t("machine.facts.leftOut", { count: parts.skipped }) : t("machine.facts.differentHint") },
    { name: t("machine.facts.size"), value: parts.size ? sizeText(parts.size) : NONE, hint: t("machine.facts.sizeHint") },
    { name: t("machine.facts.drawnIn"), value: program ?? NONE, hint: t("machine.facts.drawnInHint") },
  ];
}

/** What it does. The rows stay without a motion, so every module's card looks alike. */
function motionFacts(motion: MotionFile | null, shots: number): Fact[] {
  const cycle = motion && timing(motion.steps).cycle;
  return [
    { name: t("machine.facts.cycle"), value: cycle ? seconds(cycle) : NONE, also: cycle ? t("machine.facts.anHour", { times: numberText(3600 / cycle) }) : undefined, hint: t("machine.facts.anHourHint") },
    { name: t("machine.facts.movingGroups"), value: motion ? numberText(moversOf(motion)) : NONE, hint: t("machine.facts.movingGroupsHint") },
    { name: t("machine.facts.steps"), value: motion ? numberText(motion.steps.length) : NONE },
    { name: t("machine.facts.tour"), value: shots > 0 ? t("counts.shots", { count: shots }) : NONE, hint: t("machine.facts.tourHint") },
  ];
}
const NONE = "–";

/** Facts, one to a row, under a hairline. */
function Facts({ label, facts }: { label: string; facts: Fact[] }) {
  return (
    <dl aria-label={label} className="flex flex-col border-t border-foreground/10 pt-2">
      {facts.map(({ name, value, also, hint, href }) => (
        <div key={name} data-says={hint} className="flex h-6.5 items-center justify-between gap-4 text-[13px]">
          <dt className="shrink-0 text-muted-foreground">{name}</dt>
          <dd className={cn("truncate tabular-nums", value === NONE ? "text-muted-foreground" : "font-medium")}>
            {href ? (
              <Link href={href} className="focus-ring underline-offset-3 hover:underline">
                <StatusDot state="busy">{value}</StatusDot>
              </Link>
            ) : (
              value
            )}
            {also && <span className="font-normal text-muted-foreground"> · {also}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
