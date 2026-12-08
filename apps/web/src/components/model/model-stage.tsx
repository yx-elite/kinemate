"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { type JobKind, type ModuleJob, TreeFile } from "@kinemate/schema";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { type ReactNode, useMemo, useState } from "react";
import { ActionButton } from "@/components/action-button";
import { BuilderChip } from "@/components/builder-chip";
import { useBuilder } from "@/components/builder-state";
import { RefreshCWIcon } from "@/components/icons/refresh-cw";
import { XIcon } from "@/components/icons/x";
import { Tag } from "@/components/tag";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogOverlay, DialogPortal, DialogTrigger } from "@/components/ui/dialog";
import { usePhone } from "@/hooks/use-phone";
import { api } from "@/lib/api";
import { moduleApi, moduleHref } from "@/lib/hrefs";
import { ProcessingCard, STEP_WORDS } from "@/components/workspace/processing-card";
import { isLive, useModuleJobs } from "@/components/workspace/use-module-jobs";
import { PartsTree, partCount } from "./parts-tree";

/**
 * The Model page: the 3D stage fills everything right of the panel, and the controls float on it.
 * The parts tree floats on the left, or opens as a drawer on a phone. The processing card floats at
 * the bottom while a job runs. The stage stays empty until the 3D file exists.
 */
export function ModelStage({ workspaceId, moduleId, revision }: { workspaceId: string; moduleId: string; revision: string | null }) {
  const { canEdit } = useBuilder();
  const [read, setRead] = useState<{ revision: string; tree: TreeFile | null }>();
  const tree = read && read.revision === revision ? read.tree : undefined;

  // After each read of the jobs, read the tree while it is still missing and nothing here is
  // making it. That covers a scan that ends between two reads, and a teammate's screen, which
  // never sees the builder's jobs.
  const { jobs, busy, start, cancel } = useModuleJobs(workspaceId, moduleId, async (list) => {
    const scanning = list.some((candidate) => candidate.revision === revision && candidate.kind === "scan" && isLive(candidate));
    if (!revision || tree || scanning) return;
    setRead({ revision, tree: await api.get(moduleApi(workspaceId, moduleId, `revisions/${revision}/tree`), TreeFile.nullable()) });
  });
  const ofRevision = jobs.filter((candidate) => candidate.revision === revision);
  const job = ofRevision.find(isLive) ?? ofRevision.find((candidate) => candidate.state === "failed");
  const parts = useMemo(() => (tree ? partCount(tree.nodes) : undefined), [tree]);

  return (
    <div className="stage absolute inset-0 overflow-hidden max-md:top-band">
      <Waiting>{waitingText({ revision, tree, job, canEdit, busy, start, overview: moduleHref(workspaceId, moduleId) })}</Waiting>
      {tree && revision && <TreePlace nodes={tree.nodes} revision={revision} />}
      <div className="absolute top-3 right-3">
        <BuilderChip />
      </div>
      <AnimatePresence>
        {job && isLive(job) && (
          <motion.div
            key={job.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="float absolute inset-x-3 bottom-3 md:left-1/2 md:w-96 md:-translate-x-1/2 max-md:bottom-16"
          >
            <ProcessingCard job={job} parts={parts} canCancel={canEdit} busy={busy} onCancel={() => cancel(job.id)} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type WaitingInput = {
  revision: string | null;
  tree: TreeFile | null | undefined;
  job: ModuleJob | undefined;
  canEdit: boolean;
  busy: boolean;
  start: (kind: JobKind, revision: string) => void;
  overview: string;
};

/** What the empty stage says, and the one thing you can do about it. */
function waitingText({ revision, tree, job, canEdit, busy, start, overview }: WaitingInput): { title: string; detail: string; action?: ReactNode } {
  if (!revision) {
    return {
      title: "No STEP file yet",
      detail: "Import one on the Overview page. Its parts tree shows here within seconds.",
      action: (
        <Link href={overview} className={buttonVariants({ variant: "raised", size: "sm" })}>
          Go to Overview
        </Link>
      ),
    };
  }
  const button = (label: string, kind: JobKind) =>
    canEdit && (
      <ActionButton icon={RefreshCWIcon} variant="raised" size="sm" disabled={busy} onClick={() => start(kind, revision)}>
        {label}
      </ActionButton>
    );
  if (job?.state === "failed") {
    const title = job.kind === "scan" ? "Kinemate couldn't read the parts tree" : "Processing stopped";
    return { title, detail: job.error?.message ?? "", action: !job.elsewhere || job.error?.code === "STOPPED_ELSEWHERE" ? button("Try again", job.kind) : undefined };
  }
  if (tree === null && !job) {
    return canEdit
      ? { title: "3D model on its way", detail: `The parts tree of ${revision} hasn't been read yet.`, action: button("Read the parts tree", "scan") }
      : { title: "3D model on its way", detail: `The parts tree of ${revision} shows once the builder's Kinemate has read it.` };
  }
  if (job?.step) return { title: "3D model on its way", detail: STEP_WORDS[job.step] };
  if (job) return { title: "3D model on its way", detail: job.state === "waiting" ? "Waiting its turn" : "" };
  return { title: "3D model on its way", detail: tree ? "The parts tree is ready. The 3D preview comes in a later update." : "" };
}

function Waiting({ children: { title, detail, action } }: { children: { title: string; detail: string; action?: ReactNode } }) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center p-gutter">
      <div role="status" className="pointer-events-auto flex max-w-xs flex-col items-center gap-3 text-center">
        <div className="flex flex-col gap-1">
          <p className="font-heading text-base font-semibold tracking-tight">{title}</p>
          {detail && <p className="text-[13px] text-muted-foreground">{detail}</p>}
        </div>
        {action}
      </div>
    </div>
  );
}

/** The parts tree: a card floating on the left of the stage, or a drawer on a phone. */
function TreePlace({ nodes, revision }: { nodes: TreeFile["nodes"]; revision: string }) {
  const phone = usePhone();
  const parts = useMemo(() => partCount(nodes).toLocaleString(), [nodes]);
  const title = (
    <div className="flex h-band shrink-0 items-center gap-2 px-4">
      <h2 className="text-sm font-semibold">Parts</h2>
      <Tag>{parts}</Tag>
      <Tag className="ml-auto">{revision}</Tag>
    </div>
  );

  if (!phone) {
    return (
      <section aria-label="Parts tree" className="card absolute top-3 left-3 flex max-h-[calc(100%-1.5rem)] w-72 flex-col overflow-hidden">
        {title}
        <PartsTree nodes={nodes} label={`Parts of ${revision}`} />
      </section>
    );
  }
  // A dialog, so Escape closes it and focus stays inside while it is open.
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="raised" size="sm" className="absolute bottom-3 left-3" />}>
        Parts <Tag>{parts}</Tag>
      </DialogTrigger>
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Popup
          aria-label="Parts tree"
          className="float fixed inset-x-2 bottom-2 z-50 flex max-h-[75dvh] flex-col overflow-hidden outline-none transition-transform duration-300 ease-out data-ending-style:translate-y-full data-starting-style:translate-y-full"
        >
          <div className="flex items-center pr-2.5">
            <div className="min-w-0 flex-1">{title}</div>
            <DialogClose render={<Button variant="quiet" size="icon-sm" aria-label="Close parts tree" />}>
              <XIcon size={16} />
            </DialogClose>
          </div>
          <PartsTree nodes={nodes} label={`Parts of ${revision}`} />
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}
