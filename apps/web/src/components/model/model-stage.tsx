"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { ModuleJob, TreeFile } from "@kinemate/schema";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { type ReactNode, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ActionButton } from "@/components/action-button";
import { BuilderChip } from "@/components/builder-chip";
import { useBuilder } from "@/components/builder-state";
import { RefreshCWIcon } from "@/components/icons/refresh-cw";
import { XIcon } from "@/components/icons/x";
import { ProgressBar } from "@/components/progress-bar";
import { Tag } from "@/components/tag";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogOverlay, DialogPortal, DialogTrigger } from "@/components/ui/dialog";
import { useReadWhileShown } from "@/hooks/use-read-while-shown";
import { usePhone } from "@/hooks/use-phone";
import { api } from "@/lib/api";
import { moduleApi, moduleHref } from "@/lib/hrefs";
import { windowId } from "@/lib/window-id";
import { PartsTree, partCount } from "./parts-tree";

/**
 * While a job runs the screen asks four times a second: a scan often ends in under a second, and
 * its tree should show at once. The answer comes from the helper's memory, so asking is cheap.
 * Otherwise less often.
 */
const ASK_WHILE_RUNNING = 250;
const ASK_OTHERWISE = 3_000;

/** What a job is doing, in words. */
const JOB_WORDS: Record<ModuleJob["kind"], string> = { scan: "Reading the parts tree" };

/**
 * The Model page: the 3D stage fills everything right of the panel, and the controls float on it.
 * The parts tree floats on the left, or opens as a drawer on a phone. The stage stays empty until
 * the 3D file exists.
 */
export function ModelStage({ workspaceId, moduleId, revision }: { workspaceId: string; moduleId: string; revision: string | null }) {
  const { canEdit } = useBuilder();
  const [jobs, setJobs] = useState<ModuleJob[]>([]);
  const [read, setRead] = useState<{ revision: string; tree: TreeFile | null }>();
  const [busy, startTransition] = useTransition();
  const tree = read && read.revision === revision ? read.tree : undefined;
  const job = jobs.find((candidate) => candidate.revision === revision);
  const working = job?.state === "running" || job?.state === "waiting";
  const jobsPath = moduleApi(workspaceId, moduleId, "jobs");

  // Each read asks for the jobs, then for the tree while it is still missing and nothing here is
  // making it. That covers a scan that ends between two reads, and a teammate's screen, which
  // never sees the builder's jobs. A failed read keeps what is shown. The next one tries again.
  const readJobs = async () => {
    try {
      const list = await api.get(jobsPath, z.array(ModuleJob));
      setJobs(list);
      const mine = list.find((candidate) => candidate.revision === revision);
      if (!revision || tree || mine?.state === "running" || mine?.state === "waiting") return;
      setRead({ revision, tree: await api.get(moduleApi(workspaceId, moduleId, `revisions/${revision}/tree`), TreeFile.nullable()) });
    } catch {}
  };
  useReadWhileShown(readJobs, working ? ASK_WHILE_RUNNING : ASK_OTHERWISE);

  const act = (work: () => Promise<unknown>) =>
    startTransition(async () => {
      try {
        await work();
      } catch (failure) {
        toast.error((failure as Error).message);
      }
      await readJobs();
    });
  const scan = () => act(() => api.post(jobsPath, z.array(ModuleJob), { window: windowId(), revision }));
  const cancel = (id: string) => act(() => api.delete(jobsPath, { window: windowId(), job: id }));

  return (
    <div className="stage absolute inset-0 overflow-hidden max-md:top-band">
      <Waiting>{waitingText({ revision, tree, job, canEdit, busy, scan, overview: moduleHref(workspaceId, moduleId) })}</Waiting>
      {tree && revision && <TreePlace nodes={tree.nodes} revision={revision} />}
      <div className="absolute top-3 right-3">
        <BuilderChip />
      </div>
      <AnimatePresence>
        {working && job && (
          <motion.section
            key={job.id}
            aria-label="Processing"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="float absolute inset-x-3 bottom-3 flex flex-col gap-3 p-4 md:left-1/2 md:w-96 md:-translate-x-1/2"
          >
            <div className="flex items-center justify-between gap-4">
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{JOB_WORDS[job.kind]}</span>
                <span className="text-xs text-muted-foreground">{job.state === "waiting" ? `${job.revision} · Waiting its turn` : job.revision}</span>
              </span>
              {canEdit && (
                <ActionButton icon={XIcon} variant="quiet" size="sm" className="-mr-2.5" disabled={busy} onClick={() => cancel(job.id)}>
                  Cancel
                </ActionButton>
              )}
            </div>
            <ProgressBar label={JOB_WORDS[job.kind]} value={job.count && job.count.total > 0 ? job.count.done / job.count.total : undefined} />
          </motion.section>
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
  scan: () => void;
  overview: string;
};

/** What the empty stage says, and the one thing you can do about it. */
function waitingText({ revision, tree, job, canEdit, busy, scan, overview }: WaitingInput): { title: string; detail: string; action?: ReactNode } {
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
  const tryAgain = (label: string) =>
    canEdit && (
      <ActionButton icon={RefreshCWIcon} variant="raised" size="sm" disabled={busy} onClick={scan}>
        {label}
      </ActionButton>
    );
  if (job?.state === "failed") return { title: "Kinemate couldn't read the parts tree", detail: job.error?.message ?? "", action: tryAgain("Try again") };
  if (job) return { title: "3D model on its way", detail: `${JOB_WORDS[job.kind]}…` };
  if (tree === null) {
    return canEdit
      ? { title: "3D model on its way", detail: `The parts tree of ${revision} hasn't been read yet.`, action: tryAgain("Read the parts tree") }
      : { title: "3D model on its way", detail: `The parts tree of ${revision} shows once the builder's Kinemate has read it.` };
  }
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
