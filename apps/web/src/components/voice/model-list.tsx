"use client";

import { SpeechState, type SpeechModelState } from "@kinemate/schema";
import { Check, Download, X } from "lucide-react";
import type { ReactNode } from "react";
import { DeleteButton } from "@/components/delete-button";
import { ProgressBar } from "@/components/progress-bar";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { OpenAiKeyDialog, ServiceDialog } from "./cloud-dialogs";
import type { Speech } from "./use-speech";

/** Where each column starts, the same in the header and every row, so the columns line up. A phone shows only the name and the action. */
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 sm:grid-cols-[minmax(0,1fr)_104px_64px_minmax(132px,auto)]";
/** Quality and size, which a phone leaves out. */
const WIDE_ONLY = "max-sm:hidden";

const megabytes = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;

/** A table of models: the name and what it is good at, its quality, its size, and what you can do with it. */
function ModelTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="table" aria-label={label} className="divide-y divide-border/50 border-b border-border/50">
      <div role="row" className={`${COLUMNS} py-2 text-xs font-medium text-muted-foreground`}>
        <span role="columnheader">Model</span>
        <span role="columnheader" className={WIDE_ONLY}>
          Quality
        </span>
        <span role="columnheader" className={WIDE_ONLY}>
          Size
        </span>
        <span role="columnheader" className="sr-only">
          Action
        </span>
      </div>
      {children}
    </div>
  );
}

function ModelRow({ name, note, more, quality, size, children }: { name: string; note: string; more?: ReactNode; quality: string; size: string; children: ReactNode }) {
  return (
    <div role="row" className={`${COLUMNS} py-3`}>
      <div role="cell" className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium text-foreground">{name}</span>
        <span className="text-[13px] leading-5 text-muted-foreground">{note}</span>
        {more}
      </div>
      <span role="cell" className={`${WIDE_ONLY} text-[13px]`}>
        {quality}
      </span>
      <span role="cell" className={`${WIDE_ONLY} text-[13px] text-muted-foreground tabular-nums`}>
        {size}
      </span>
      <div role="cell" className="flex items-center justify-end gap-1">
        {children}
      </div>
    </div>
  );
}

/** "In use" for the chosen model, or a button to choose it. */
function UseButton({ name, inUse, onUse }: { name: string; inUse: boolean; onUse: () => void }) {
  if (inUse) {
    return (
      <span className="flex h-7 items-center gap-1.5 px-2.5 text-[13px] font-medium text-foreground">
        <Check size={14} aria-hidden />
        In use
      </span>
    );
  }
  return (
    <Button variant="raised" size="sm" aria-label={`Use ${name}`} onClick={onUse}>
      Use
    </Button>
  );
}

/** What you can do with a model on this computer: download it, watch it come, use it or delete it. */
function LocalAction({ model, speech }: { model: SpeechModelState; speech: Speech }) {
  const { act, change } = speech;
  const path = `speech/models/${model.id}`;
  if (model.download) {
    const part = model.download.done / model.download.total;
    return (
      <>
        <div className="flex w-24 flex-col gap-1.5">
          <span className="text-xs text-muted-foreground tabular-nums">{Math.floor(part * 100)}%</span>
          <ProgressBar label={`Downloading ${model.name}`} value={part} />
        </div>
        <Button variant="quiet" size="icon-sm" aria-label={`Cancel the download of ${model.name}`} title="Cancel the download" className="-mr-1.5" onClick={() => act(() => api.delete(path))}>
          <X />
        </Button>
      </>
    );
  }
  if (!model.installed) {
    return (
      <Button variant="raised" size="sm" aria-label={`Download ${model.name}`} onClick={() => act(() => api.post(path, SpeechState, {}))}>
        <Download />
        Download
      </Button>
    );
  }
  return (
    <>
      <UseButton name={model.name} inUse={speech.state.voice.model === model.id} onUse={() => change({ model: model.id })} />
      <DeleteButton className="-mr-1.5" label={`Delete ${model.name}`} title={`Delete ${model.name}?`} description={`It frees ${megabytes(model.size)} on this computer.`} onDelete={() => api.delete(path)} done="Model deleted" onDone={speech.reload}>
        You can download it again at any time.
      </DeleteButton>
    </>
  );
}

/** The models you can download and run on this computer. */
export function LocalList({ speech }: { speech: Speech }) {
  return (
    <ModelTable label="Speech models on this computer">
      {speech.state.models.map((model) => (
        <ModelRow
          key={model.id}
          name={model.name}
          note={model.note}
          quality={model.quality}
          size={megabytes(model.size)}
          more={
            <>
              <span className="text-xs text-muted-foreground">Licence: {model.licence}</span>
              {model.problem && (
                <span role="alert" className="text-[13px] text-bad">
                  {model.problem}
                </span>
              )}
            </>
          }
        >
          <LocalAction model={model} speech={speech} />
        </ModelRow>
      ))}
    </ModelTable>
  );
}

/** The speech services on the internet: OpenAI's own, and any service that works like it. */
export function CloudList({ speech }: { speech: Speech }) {
  const { state, change } = speech;
  const service = state.voice.service;
  return (
    <ModelTable label="Speech services in the cloud">
      <ModelRow name="GPT Transcribe" note="Sends your audio to OpenAI." quality="Not measured" size="None">
        {state.keys.openai ? (
          <>
            <UseButton name="GPT Transcribe" inUse={state.voice.model === "openai"} onUse={() => change({ model: "openai" })} />
            <DeleteButton className="-mr-1.5" label="Remove the OpenAI key" title="Remove the OpenAI key?" description="It leaves this computer's keychain." onDelete={() => api.delete("speech/cloud/openai")} done="Key removed" onDone={speech.reload}>
              Voice then needs another speech model.
            </DeleteButton>
          </>
        ) : (
          <OpenAiKeyDialog onSaved={speech.setState} />
        )}
      </ModelRow>
      <ModelRow
        name="OpenAI-compatible"
        note="Sends your audio to the service you set up."
        quality="Not measured"
        size="None"
        more={
          service && (
            <span className="text-xs break-all text-muted-foreground">
              {service.model} at {service.baseUrl}
            </span>
          )
        }
      >
        {service && <UseButton name="OpenAI-compatible" inUse={state.voice.model === "compatible"} onUse={() => change({ model: "compatible" })} />}
        <ServiceDialog service={service} onSaved={speech.setState} />
        {service && (
          <DeleteButton className="-mr-1.5" label="Remove the service" title="Remove the speech service?" description="Its address, model and key leave this computer." onDelete={() => api.delete("speech/cloud/compatible")} done="Service removed" onDone={speech.reload}>
            You can set it up again at any time.
          </DeleteButton>
        )}
      </ModelRow>
    </ModelTable>
  );
}
