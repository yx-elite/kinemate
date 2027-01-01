"use client";

import { SpeechState, type SpeechModelState } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { Check, Download, X } from "lucide-react";
import type { ReactNode } from "react";
import { DeleteButton } from "@/components/delete-button";
import { ProgressBar } from "@/components/progress-bar";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { OpenAiKeyDialog, ServiceDialog } from "./cloud-dialogs";
import type { Speech } from "./use-speech";

/** Where each column starts, the same in the header and every row, so the columns line up. A phone shows only the name and the action. */
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 sm:grid-cols-[minmax(0,1fr)_104px_64px_minmax(132px,auto)]";
/** Quality and size, which a phone leaves out. */
const WIDE_ONLY = "max-sm:hidden";

const megabytes = (bytes: number) => numberText(bytes / 1e6, 0, { style: "unit", unit: "megabyte" });

/** A table of models: the name and what it is good at, its quality, its size, and what you can do with it. */
function ModelTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="table" aria-label={label} className="divide-y divide-border/50 border-b border-border/50">
      <div role="row" className={`${COLUMNS} py-2 text-xs font-medium text-muted-foreground`}>
        <span role="columnheader">{t("voice.model.columns.model")}</span>
        <span role="columnheader" className={WIDE_ONLY}>
          {t("voice.model.columns.quality")}
        </span>
        <span role="columnheader" className={WIDE_ONLY}>
          {t("voice.model.columns.size")}
        </span>
        <span role="columnheader" className="sr-only">
          {t("voice.model.columns.action")}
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
        {t("voice.model.inUse")}
      </span>
    );
  }
  return (
    <Button variant="raised" size="sm" aria-label={t("voice.model.useNamed", { model: name })} onClick={onUse}>
      {t("voice.model.use")}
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
          <span className="text-xs text-muted-foreground tabular-nums">{numberText(Math.floor(part * 100) / 100, 0, { style: "percent" })}</span>
          <ProgressBar label={t("voice.model.downloading", { model: model.name })} value={part} />
        </div>
        <Tip label={t("voice.model.cancel")}>
          <Button variant="quiet" size="icon-sm" aria-label={t("voice.model.cancelNamed", { model: model.name })} className="-mr-1.5" onClick={() => act(() => api.delete(path))}>
            <X />
          </Button>
        </Tip>
      </>
    );
  }
  if (!model.installed) {
    return (
      <Button variant="raised" size="sm" aria-label={t("voice.model.downloadNamed", { model: model.name })} onClick={() => act(() => api.post(path, SpeechState, {}))}>
        <Download />
        {t("voice.model.download")}
      </Button>
    );
  }
  return (
    <>
      <UseButton name={model.name} inUse={speech.state.voice.model === model.id} onUse={() => change({ model: model.id })} />
      <DeleteButton className="-mr-1.5" label={t("voice.model.delete.name", { model: model.name })} title={t("voice.model.delete.title", { model: model.name })} description={t("voice.model.delete.about", { size: megabytes(model.size) })} onDelete={() => api.delete(path)} done={t("voice.model.delete.done")} onDone={speech.reload}>
        {t("voice.model.delete.again")}
      </DeleteButton>
    </>
  );
}

/** The models you can download and run on this computer. */
export function LocalList({ speech }: { speech: Speech }) {
  return (
    <ModelTable label={t("voice.tables.here")}>
      {speech.state.models.map((model) => (
        <ModelRow
          key={model.id}
          name={model.name}
          note={model.note}
          quality={model.quality}
          size={megabytes(model.size)}
          more={
            <>
              <span className="text-xs text-muted-foreground">{t("voice.model.licence", { licence: model.licence })}</span>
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
    <ModelTable label={t("voice.tables.cloud")}>
      <ModelRow name="GPT Transcribe" note={t("voice.cloud.openAi.about")} quality={t("voice.cloud.notMeasured")} size={t("voice.cloud.noSize")}>
        {state.keys.openai ? (
          <>
            <UseButton name="GPT Transcribe" inUse={state.voice.model === "openai"} onUse={() => change({ model: "openai" })} />
            <DeleteButton className="-mr-1.5" label={t("voice.cloud.openAi.remove.name")} title={t("voice.cloud.openAi.remove.title")} description={t("voice.cloud.openAi.remove.about")} onDelete={() => api.delete("speech/cloud/openai")} done={t("voice.cloud.openAi.remove.done")} onDone={speech.reload}>
              {t("voice.cloud.openAi.remove.after")}
            </DeleteButton>
          </>
        ) : (
          <OpenAiKeyDialog onSaved={speech.setState} />
        )}
      </ModelRow>
      <ModelRow
        name={t("voice.cloud.service.name")}
        note={t("voice.cloud.service.about")}
        quality={t("voice.cloud.notMeasured")}
        size={t("voice.cloud.noSize")}
        more={
          service && (
            <span className="text-xs break-all text-muted-foreground">
              {t("voice.cloud.service.at", { model: service.model, address: service.baseUrl })}
            </span>
          )
        }
      >
        {service && <UseButton name={t("voice.cloud.service.name")} inUse={state.voice.model === "compatible"} onUse={() => change({ model: "compatible" })} />}
        <ServiceDialog service={service} keySaved={state.keys.service} onSaved={speech.setState} />
        {service && (
          <DeleteButton className="-mr-1.5" label={t("voice.cloud.service.remove.name")} title={t("voice.cloud.service.remove.title")} description={t("voice.cloud.service.remove.about")} onDelete={() => api.delete("speech/cloud/compatible")} done={t("voice.cloud.service.remove.done")} onDone={speech.reload}>
            {t("voice.cloud.service.remove.after")}
          </DeleteButton>
        )}
      </ModelRow>
    </ModelTable>
  );
}
