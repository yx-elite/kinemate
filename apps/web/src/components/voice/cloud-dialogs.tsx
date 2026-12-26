"use client";

import { sharesKey, SpeechState, type SpeechService } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { type ReactNode, useState } from "react";
import { AppDialog, DialogHeading, FormFooter } from "@/components/app-dialog";
import { NameField } from "@/components/name-field";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";

type Saved = (state: SpeechState) => void;

/** A dialog's form that saves a cloud service: it sends, hands the new state to `onSaved` and closes. A failure shows in it. */
function CloudForm({ title, description, ready, send, close, onSaved, children }: { title: string; description: string; ready: boolean; send: () => Promise<SpeechState>; close: () => void; onSaved: Saved; children: (problem?: string) => ReactNode }) {
  const action = useAction();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        action.run(async () => {
          onSaved(await send());
          return close;
        });
      }}
    >
      <DialogSheet>
        <DialogHeading title={title} description={description} />
        <DialogBody className="flex flex-col gap-4">{children(action.error)}</DialogBody>
      </DialogSheet>
      <FormFooter submitLabel={t("common.save")} disabled={!ready || action.pending} />
    </form>
  );
}

/** Asks for your OpenAI API key and saves it in the keychain. */
export function OpenAiKeyDialog({ onSaved }: { onSaved: Saved }) {
  return (
    <AppDialog trigger={<Button variant="raised" size="sm">{t("voice.cloud.openAi.add")}</Button>}>
      {(close) => <OpenAiKeyForm close={close} onSaved={onSaved} />}
    </AppDialog>
  );
}

function OpenAiKeyForm({ close, onSaved }: { close: () => void; onSaved: Saved }) {
  const [key, setKey] = useState("");
  return (
    <CloudForm
      title={t("voice.cloud.openAi.title")}
      description={t("voice.cloud.openAi.cost")}
      ready={!!key.trim()}
      send={() => api.put("speech/cloud/openai", SpeechState, { key })}
      close={close}
      onSaved={onSaved}
    >
      {(problem) => <NameField label={t("voice.cloud.openAi.key")} type="password" value={key} onChange={setKey} problem={problem} placeholder="sk-…" hint={t("voice.cloud.keyKept")} maxLength={500} />}
    </CloudForm>
  );
}

/** Sets up, or changes, a speech service that works like OpenAI's, such as one you run yourself. `keySaved` says if it has a key. */
export function ServiceDialog({ service, keySaved, onSaved }: { service: SpeechService | null; keySaved: boolean; onSaved: Saved }) {
  return (
    <AppDialog size="form" trigger={<Button variant={service ? "quiet" : "raised"} size="sm">{service ? t("common.change") : t("voice.cloud.service.setUp")}</Button>}>
      {(close) => <ServiceForm service={service} keySaved={keySaved} close={close} onSaved={onSaved} />}
    </AppDialog>
  );
}

function ServiceForm({ service, keySaved, close, onSaved }: { service: SpeechService | null; keySaved: boolean; close: () => void; onSaved: Saved }) {
  const [baseUrl, setBaseUrl] = useState(service?.baseUrl ?? "");
  const [model, setModel] = useState(service?.model ?? "");
  const [key, setKey] = useState("");
  const keepsKey = !!service && sharesKey(service.baseUrl, baseUrl.trim());
  return (
    <CloudForm
      title={t("voice.cloud.service.title")}
      description={t("voice.cloud.service.titleAbout")}
      ready={!!baseUrl.trim() && !!model.trim()}
      // An empty key box keeps the key saved before, but only for the same address.
      send={() => api.put("speech/cloud/compatible", SpeechState, { baseUrl, model, ...(key.trim() && { key }) })}
      close={close}
      onSaved={onSaved}
    >
      {(problem) => (
        <>
          <NameField label={t("voice.cloud.service.address")} type="url" value={baseUrl} onChange={setBaseUrl} problem={problem} placeholder="https://api.groq.com/openai/v1" hint={t("voice.cloud.service.addressAbout")} maxLength={500} />
          <NameField label={t("voice.cloud.service.model")} value={model} onChange={setModel} placeholder={t("voice.cloud.service.modelExample", { model: "whisper-large-v3-turbo" })} maxLength={100} />
          <NameField label={t("voice.cloud.service.key")} type="password" value={key} onChange={setKey} placeholder={t(keepsKey ? "voice.cloud.service.keepKey" : "voice.cloud.service.noKey")} hint={t(keySaved && !keepsKey && !key.trim() ? "voice.cloud.service.dropsKey" : "voice.cloud.keyKept")} maxLength={500} />
        </>
      )}
    </CloudForm>
  );
}
