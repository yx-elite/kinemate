"use client";

import { SpeechState, type SpeechService } from "@kinemate/schema";
import { type ReactNode, useState } from "react";
import { AppDialog, DialogHeading, FormFooter } from "@/components/app-dialog";
import { NameField } from "@/components/name-field";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogSheet } from "@/components/ui/dialog";
import { useAction } from "@/hooks/use-action";
import { api } from "@/lib/api";

type Saved = (state: SpeechState) => void;

const KEY_HINT = "Kept in this computer's keychain, never in a file.";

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
      <FormFooter submitLabel="Save" disabled={!ready || action.pending} />
    </form>
  );
}

/** Asks for your OpenAI API key and saves it in the keychain. */
export function OpenAiKeyDialog({ onSaved }: { onSaved: Saved }) {
  return (
    <AppDialog trigger={<Button variant="raised" size="sm">Add API key</Button>}>
      {(close) => <OpenAiKeyForm close={close} onSaved={onSaved} />}
    </AppDialog>
  );
}

function OpenAiKeyForm({ close, onSaved }: { close: () => void; onSaved: Saved }) {
  const [key, setKey] = useState("");
  return (
    <CloudForm
      title="OpenAI API key"
      description="GPT Transcribe sends each recording to OpenAI, which writes it down. OpenAI charges your account for it."
      ready={!!key.trim()}
      send={() => api.put("speech/cloud/openai", SpeechState, { key })}
      close={close}
      onSaved={onSaved}
    >
      {(problem) => <NameField label="API key" type="password" value={key} onChange={setKey} problem={problem} placeholder="sk-…" hint={KEY_HINT} maxLength={500} />}
    </CloudForm>
  );
}

/** Sets up, or changes, a speech service that works like OpenAI's, such as one you run yourself. */
export function ServiceDialog({ service, onSaved }: { service: SpeechService | null; onSaved: Saved }) {
  return (
    <AppDialog trigger={<Button variant={service ? "quiet" : "raised"} size="sm">{service ? "Change" : "Set up"}</Button>}>
      {(close) => <ServiceForm service={service} close={close} onSaved={onSaved} />}
    </AppDialog>
  );
}

function ServiceForm({ service, close, onSaved }: { service: SpeechService | null; close: () => void; onSaved: Saved }) {
  const [baseUrl, setBaseUrl] = useState(service?.baseUrl ?? "");
  const [model, setModel] = useState(service?.model ?? "");
  const [key, setKey] = useState("");
  return (
    <CloudForm
      title="OpenAI-compatible service"
      description="Any speech service that answers like OpenAI's. Each recording is sent to it."
      ready={!!baseUrl.trim() && !!model.trim()}
      // An empty key box keeps the key saved before.
      send={() => api.put("speech/cloud/compatible", SpeechState, { baseUrl, model, ...(key.trim() && { key }) })}
      close={close}
      onSaved={onSaved}
    >
      {(problem) => (
        <>
          <NameField label="Address" type="url" value={baseUrl} onChange={setBaseUrl} problem={problem} placeholder="https://api.groq.com/openai/v1" hint="Kinemate adds /audio/transcriptions to it." maxLength={500} />
          <NameField label="Model" value={model} onChange={setModel} placeholder="For example: whisper-large-v3-turbo" maxLength={100} />
          <NameField label="API key (optional)" type="password" value={key} onChange={setKey} placeholder={service ? "Leave empty to keep the saved key" : "Leave empty if it needs none"} hint={KEY_HINT} maxLength={500} />
        </>
      )}
    </CloudForm>
  );
}
