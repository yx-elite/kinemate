"use client";

import { backedBy, type MotionFile, type RevisionRow, timing } from "@kinemate/schema";
import { backdropOf, type PreviewState } from "@kinemate/viewer";
import { Boxes } from "lucide-react";
import Link from "next/link";
import { type RefObject, useRef, useState } from "react";
import { cn } from "cn";
import { ActionLink } from "@/components/action-button";
import { useBuilder } from "@/components/builder-state";
import { BoxIcon } from "@/components/icons/box";
import { SparklesIcon } from "@/components/icons/sparkles";
import { LiveMachine, type Shown } from "@/components/machine/live-machine";
import { BlankCycle, type ClockHandle, MiniCycle } from "@/components/machine/mini-cycle";
import { isProcessed, type Processed } from "@/components/machine/processed";
import { PersonAvatar } from "@/components/person-avatar";
import { Tag } from "@/components/tag";
import { useBox } from "@/hooks/use-box";
import { useDark } from "@/hooks/use-dark";
import { modelHref, motionHref } from "@/lib/hrefs";
import { count, countOf, moversOf, seconds, sizeText } from "@/lib/module-facts";
import { madeBy } from "./record-row";
import type { StepImporter } from "./source-files";

/**
 * The top of the Overview: the newest processed revision on a wide stage, running its cycle, with its file, its numbers and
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
}: {
  workspaceId: string;
  moduleId: string;
  revisions: RevisionRow[] | undefined;
  importer: RefObject<StepImporter | null>;
  look: Shown;
  motion: MotionFile | null;
  /** How many shots its tour has, when someone made one. */
  shots: number;
}) {
  const shown = revisions?.find(isProcessed);
  if (!shown) {
    const newest = revisions?.[0];
    if (revisions && !newest) return <ImportSlot importer={importer} />;
    return (
      <div role="status" className={cn(FRAME, "slot grid place-items-center p-card text-center text-sm text-muted-foreground")}>
        {newest && `The 3D preview shows here once ${newest.id} is processed.`}
      </div>
    );
  }
  return <Stage workspaceId={workspaceId} moduleId={moduleId} revision={shown} look={look} motion={motion} shots={shots} />;
}

/** The stage's height, shared with the empty place so the page doesn't jump when the model arrives. */
const FRAME = "h-80 w-full @3xl:h-[clamp(500px,54vh,600px)]";

/**
 * The empty place of a module with no STEP file. The builder drops a file on it, or clicks it to
 * choose one. Anyone else only reads that nothing is here yet.
 */
function ImportSlot({ importer }: { importer: RefObject<StepImporter | null> }) {
  const { canEdit } = useBuilder();
  const [over, setOver] = useState(false);
  const words = canEdit ? { title: "Drop a STEP file here", detail: "or click to choose one. The machine shows here once it is processed." } : { title: "No machine yet", detail: "It shows here once a STEP file is imported and processed." };
  return (
    <button
      type="button"
      aria-label={canEdit ? "Import a STEP file" : undefined}
      disabled={!canEdit}
      onClick={() => importer.current?.pick()}
      onDragOver={(event) => {
        // Without this the browser refuses the drop and opens the file instead.
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const file = event.dataTransfer.files[0];
        if (file && canEdit) importer.current?.importFile(file);
      }}
      className={cn(FRAME, "slot flex flex-col items-center justify-center gap-3 p-card text-center transition-colors enabled:cursor-pointer enabled:hover:bg-muted/50", over && canEdit && "bg-muted")}
    >
      <Boxes aria-hidden size={32} strokeWidth={1.5} className="text-muted-foreground" />
      <span className="flex flex-col gap-1">
        <span className="text-sm font-medium">{words.title}</span>
        <span className="max-w-64 text-xs text-muted-foreground">{words.detail}</span>
      </span>
    </button>
  );
}

/** From this width of the stage its card floats on it, beside the machine, else it stands under it. The same as `@3xl` in the classes. */
const BESIDE = 768;
/** How far the card stands from the stage's edges, in pixels. */
const GAP = 12;

function Stage({ workspaceId, moduleId, revision, look, motion, shots }: { workspaceId: string; moduleId: string; revision: Processed; look: Shown; motion: MotionFile | null; shots: number }) {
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
  const cycle = motion && motion.steps.length > 0 ? motion : null;
  return (
    <article ref={stage} data-turns="" className="studio [--studio-corner:var(--radius-xl)]">
      {!plain && <div aria-hidden style={backdrop.style} className="stage absolute inset-0" />}
      <Link href={modelHref(workspaceId, moduleId, revision.id)} aria-label={`Open ${revision.id} in 3D`} className="covers" />
      <div className={cn(FRAME, "relative")}>
        {stageBox && (
          <LiveMachine
            workspaceId={workspaceId}
            moduleId={moduleId}
            revision={revision}
            look={look}
            motion={motion}
            dark={plain ? dark : backdrop.dark}
            around={plain ? undefined : backdrop}
            covered={covered}
            paused={paused}
            onLive={setRuns}
            label={`3D preview of ${revision.id}`}
            onState={setState}
            onTime={(at) => clock.current?.(at)}
            className="absolute inset-0"
          />
        )}
        {state !== "ready" && (
          <p role="status" className="absolute inset-0 grid place-items-center p-card text-center text-sm text-muted-foreground">
            {state === "failed" && "This browser couldn't show the 3D preview."}
          </p>
        )}
      </div>
      {/* On a light page the card is dark over a dark background, as in the 3D workspace. Over a light one on a dark page it lets less through. */}
      <div
        ref={card}
        className={cn(
          "live-note relative z-[2] flex flex-col gap-4 p-4 [--note-corner:0px] @3xl:absolute @3xl:inset-y-0 @3xl:right-0 @3xl:m-3 @3xl:w-[308px] @3xl:[--note-corner:var(--radius-xl)]",
          !plain && !dark && backdrop.dark && "dark-island",
          !plain && dark && !backdrop.dark && "[--note:88%]",
        )}
      >
        <FileLine revision={revision} />
        <Facts label="Model facts" facts={machineFacts(revision)} />
        <div className="mt-auto flex flex-col gap-3">
          <Facts label="Motion facts" facts={motionFacts(cycle, shots)} />
          {cycle ? <MiniCycle motion={cycle} ref={clock} words short runs={runs} paused={paused} onPause={setPaused} /> : <BlankCycle />}
          <div className="mt-1 flex gap-2 *:flex-1">
            <ActionLink icon={BoxIcon} href={modelHref(workspaceId, moduleId)}>
              Open in 3D
            </ActionLink>
            {/* This page is where a module gets its motion too, so the way there is always open. */}
            <ActionLink icon={SparklesIcon} variant="raised" href={motionHref(workspaceId, moduleId)}>
              {cycle ? "Motion" : "Add motion"}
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
        <p title={fileName} className="line-clamp-2 text-[13px] leading-[18px] font-medium wrap-anywhere">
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

type Fact = { name: string; value: string; /** Quieter words after the value. */ also?: string; hint?: string };

/** What the machine is: its parts, its size and the program that drew it. */
function machineFacts({ parts, model, program }: Processed): Fact[] {
  return [
    { name: "Parts", value: count(parts.placed), also: `${count(model.shapes)} different`, hint: parts.skipped > 0 ? `${count(parts.skipped)} left out` : "Copies of a part count once as different" },
    { name: "Size", value: parts.size ? sizeText(parts.size) : NONE, hint: "Long × wide × high" },
    { name: "Drawn in", value: program ?? NONE, hint: "The design program its STEP file names" },
  ];
}

/** What it does. The rows stay without a motion, so every module's card looks alike. */
function motionFacts(motion: MotionFile | null, shots: number): Fact[] {
  const cycle = motion && timing(motion.steps).cycle;
  return [
    { name: "Cycle", value: cycle ? seconds(cycle) : NONE, also: cycle ? `${count(3600 / cycle)} an hour` : undefined, hint: "How often it runs in an hour without a stop" },
    { name: "Moving groups", value: motion ? count(moversOf(motion)) : NONE, hint: "Belts, slides and turns" },
    { name: "Steps", value: motion ? count(motion.steps.length) : NONE },
    { name: "Tour", value: shots > 0 ? countOf(shots, "shot") : NONE, hint: "The showcase tour you made" },
  ];
}
const NONE = "–";

/** Facts, one to a row, under a hairline. */
function Facts({ label, facts }: { label: string; facts: Fact[] }) {
  return (
    <dl aria-label={label} className="flex flex-col border-t border-foreground/10 pt-2">
      {facts.map(({ name, value, also, hint }) => (
        <div key={name} title={hint} className="flex h-6.5 items-center justify-between gap-4 text-[13px]">
          <dt className="shrink-0 text-muted-foreground">{name}</dt>
          <dd className={cn("truncate tabular-nums", value === NONE ? "text-muted-foreground" : "font-medium")}>
            {value}
            {also && <span className="font-normal text-muted-foreground"> · {also}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}
