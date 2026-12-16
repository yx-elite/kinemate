"use client";

import type { LookFile, RevisionRow } from "@kinemate/schema";
import { ModelPreview, type PreviewState } from "@kinemate/viewer";
import { useReducedMotion } from "motion/react";
import Link from "next/link";
import { Boxes } from "lucide-react";
import { type RefObject, useState } from "react";
import { cn } from "cn";
import { useBuilder } from "@/components/builder-state";
import { backdropOf } from "@/components/look/backdrop";
import { PersonAvatar } from "@/components/person-avatar";
import { Tag } from "@/components/tag";
import { buttonVariants } from "@/components/ui/button";
import { useDark } from "@/hooks/use-dark";
import { fileSize } from "@/lib/file-size";
import { modelHref, moduleApi } from "@/lib/hrefs";
import { madeBy } from "./record-row";
import type { StepImporter } from "./source-files";

/** What the preview takes from the module's look. */
export type Shown = Pick<LookFile, "light" | "background" | "materials">;

/** A revision that processing has finished, so it has a 3D model and part counts to show. */
export type Processed = RevisionRow & { parts: NonNullable<RevisionRow["parts"]>; model: NonNullable<RevisionRow["model"]> };
export const isProcessed = (revision: RevisionRow): revision is Processed => revision.parts !== null && revision.model !== null;

/**
 * The top of the Overview: the newest processed revision, slowly turning, and its numbers on four cards. The
 * whole preview is one link that opens that revision on the Model page. The link always names the
 * revision: this page's list can be a moment old, such as right after an import, and the Model
 * page would then open a newer revision than the one shown here. Before any revision is
 * processed, it is an empty place that says what will show there, and takes the module's first
 * STEP file. The machine shows in the light and on the background its builder chose.
 */
export function ModulePreview({
  workspaceId,
  moduleId,
  revisions,
  importer,
  look,
}: {
  workspaceId: string;
  moduleId: string;
  revisions: RevisionRow[] | undefined;
  importer: RefObject<StepImporter | null>;
  look: Shown;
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
  return (
    <div className="grid grid-cols-1 gap-stack">
      <Preview revision={shown} look={look} src={`/api/${moduleApi(workspaceId, moduleId, `revisions/${shown.id}/model/model-far.glb`)}`} href={modelHref(workspaceId, moduleId, shown.id)} />
      <Facts revision={shown} />
    </div>
  );
}

/** The preview's shape, shared with the empty place so the page doesn't jump when the model arrives. */
const FRAME = "aspect-[4/3] w-full @2xl:aspect-[16/10]";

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

function Preview({ revision, src, href, look }: { revision: Processed; src: string; href: string; look: Shown }) {
  const [state, setState] = useState<PreviewState>("loading");
  const still = useReducedMotion();
  const backdrop = backdropOf(look.background, useDark());
  return (
    <Link href={href} aria-label={`Open ${revision.id} in 3D`} className={cn(FRAME, "card card-link relative block bg-transparent")}>
      {/* The backdrop and all on it sit in one layer cut along one curve (`clip-card`): cut apart, the light
          backdrop would show as a thin line round the dark fades on a monitor that is not Retina. */}
      <span style={backdrop.style} className="stage clip-card absolute inset-0 block">
      {/* It never takes the pointer: on this page you scroll past it, and turn it on the Model page. */}
      <ModelPreview
        src={`${src}?made=${encodeURIComponent(revision.model.madeAt)}`}
        label={`3D preview of ${revision.id}`}
        dark={backdrop.dark}
        backdrop={backdrop.scene}
        floor={backdrop.floor}
        factory={backdrop.factory}
        placement={revision.placement}
        light={look.light}
        materials={look.materials}
        turning={!still}
        onState={setState}
        className={cn("pointer-events-none size-full transition-opacity duration-500", state === "ready" ? "opacity-100" : "opacity-0")}
      />
      {state !== "ready" && (
        <p role="status" className="absolute inset-0 grid place-items-center p-card text-center text-sm text-muted-foreground">
          {state === "loading" ? "Opening the 3D preview" : "This browser couldn't show the 3D preview."}
        </p>
      )}
      {/* A soft fade of the stage behind each line of text, so a tall machine turning past never hides it. */}
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-14 bg-linear-to-b from-(--fill-stage) to-transparent" />
      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-linear-to-t from-(--fill-stage) to-transparent" />
      <span className="absolute inset-x-3 top-3 flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <Tag>{revision.id}</Tag>
          <span className="truncate text-xs font-medium">{revision.fileName}</span>
        </span>
        <span aria-hidden className={buttonVariants({ variant: "raised", size: "sm" })}>
          Open in 3D
        </span>
      </span>
      {/* Who processed it, and when: the one thing about this model the page says nowhere else. */}
      <span className="absolute inset-x-3 bottom-3 flex items-center gap-2 text-xs text-muted-foreground">
        <PersonAvatar person={revision.model.madeBy} className="size-5" />
        <span className="truncate">Processed by {madeBy(revision.model.madeBy, revision.model.madeAt)}</span>
      </span>
      </span>
    </Link>
  );
}

const whole = (value: number) => Math.round(value).toLocaleString();

/** The numbers of the revision shown: parts, triangles, size and the 3D file. */
function Facts({ revision: { parts, model } }: { revision: Processed }) {
  const facts = [
    { name: "Parts", value: parts.placed.toLocaleString(), detail: parts.skipped > 0 ? `${parts.skipped.toLocaleString()} left out` : "All placed" },
    { name: "Triangles", value: model.triangles.toLocaleString(), detail: `${model.farTriangles.toLocaleString()} from far` },
    { name: "Size in mm", value: parts.size ? parts.size.map(whole).join(" × ") : "No size", detail: parts.size ? "Long × wide × high" : "No part is placed" },
    { name: "3D file", value: fileSize(model.bytes), detail: `${fileSize(model.farBytes)} from far` },
  ];
  return (
    <dl aria-label="Model facts" className="grid grid-cols-1 gap-stack @md:grid-cols-2">
      {facts.map(({ name, value, detail }) => (
        <div key={name} className="card flex min-w-0 flex-col gap-1 p-card">
          <dt className="text-xs font-medium text-muted-foreground">{name}</dt>
          <dd title={value} className="truncate font-heading text-lg leading-tight font-semibold tracking-tight tabular-nums">{value}</dd>
          <dd className="truncate text-xs text-muted-foreground">{detail}</dd>
        </div>
      ))}
    </dl>
  );
}
