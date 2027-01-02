"use client";

import { type MakeOptions, USUAL_EFFORT } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { Plus } from "lucide-react";
import { type KeyboardEvent, type RefObject, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ErrorNote } from "@/components/error-note";
import { XIcon } from "@/components/icons/x";
import { ASKING, BoxMenu, ChoiceMenu, useAgentChoice, Ways } from "@/components/motion/agent-choice";
import { SendButton } from "@/components/motion/send-button";
import { useSavedChoices } from "@/components/saved-choices";
import { Tip } from "@/components/tip";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useVoice } from "@/components/voice/use-voice";
import { MicButton, SpokenField, voiceProblem, VoiceStrip, withHeard } from "@/components/voice/voice-parts";
import { ENGINES } from "@/lib/agent";
import type { Picture } from "./use-talk";

const PICTURES = ["image/png", "image/jpeg", "image/webp"] as const;
const MOST_PICTURES = 4;
/** The longest side a picture is sent with, in pixels: more only costs, the AI sees it no sharper. */
const SIDE = 1568;

/** What you are writing to Kinora: your words and pictures, and the way to the files of this computer. */
export type Draft = { text: string; setText: (text: string) => void; pictures: readonly Picture[]; remove: (at: number) => void; add: (files: Iterable<File>) => Promise<void>; clear: () => void; files: RefObject<HTMLInputElement | null> };
export function useDraft(): Draft {
  const [text, setText] = useState("");
  const [pictures, setPictures] = useState<Picture[]>([]);
  const files = useRef<HTMLInputElement>(null);
  return {
    text,
    setText,
    pictures,
    files,
    remove: (at) => setPictures(pictures.filter((_, k) => k !== at)),
    clear: () => (setText(""), setPictures([])),
    add: async (list) => {
      const fine = [...list].filter((file) => PICTURES.some((type) => type === file.type)).slice(0, MOST_PICTURES - pictures.length);
      const read = await Promise.all(fine.map(smaller)).catch(() => toast.error(t("make.box.badPicture")));
      if (Array.isArray(read)) setPictures((was) => [...was, ...read].slice(0, MOST_PICTURES));
    },
  };
}

type Props = {
  draft: Draft;
  options: MakeOptions;
  busy: boolean;
  disabled?: boolean;
  /** At the start, where it stands in a tray, as a sheet does: with no edge of its own, and no light while you write. */
  big?: boolean;
  placeholder: string;
  /** The workspace's and the module's names, so the speech model spells them right. */
  names: readonly string[];
  onOptions: (options: MakeOptions) => void;
  /** Fails when nothing was sent: then your words and pictures stay. */
  onSend: (message: string, pictures: Picture[], options: MakeOptions) => Promise<unknown>;
  onStop: () => void;
};

/** What you ask Kinora for, with pictures, what she runs on and whether she asks between the steps. Drop a picture anywhere on it. */
export function MakeBox({ draft, options, busy, disabled = false, big, placeholder, names, onOptions, onSend, onStop }: Props) {
  const { text, setText, pictures, files } = draft;
  const box = useRef<HTMLTextAreaElement>(null);
  const [focused, setFocused] = useState(false);
  const [over, setOver] = useState(false);
  const [sending, setSending] = useState(false);
  const voice = useVoice({
    names,
    onHeard: (heard) => {
      setText(withHeard(text, heard));
      box.current?.focus();
    },
  });
  const { provider } = useSavedChoices();
  const [usual, setUsual] = useAgentChoice();
  // The trial runs on Claude Code, whichever AI the rest of the app uses: another AI's models mean nothing to it.
  const claude = !provider || ENGINES[provider] === "Claude";
  // With no effort picked here, each step has the usual one. What Motion runs with says nothing about a design.
  const choice = { ...usual, model: options.model ?? usual.model, effort: options.effort ?? USUAL_EFFORT };
  const asks = options.auto ? "no" : "yes";
  const row = useRef<HTMLDivElement>(null);
  const room = useRoom(row, asks);

  const send = async () => {
    const message = text.trim() || (pictures.length > 0 ? t("make.box.fromPicture") : "");
    if (!message || busy || disabled || sending) return;
    setSending(true);
    await onSend(message, [...pictures], { ...options, ...(claude && { model: choice.model }) }).then(draft.clear, () => undefined);
    setSending(false);
  };
  const onKey = (event: KeyboardEvent) => {
    if (voice.live || event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send();
  };

  return (
    <div className="flex flex-col gap-1.5">
      <form
        aria-label={t("make.box.label")}
        data-glow={over || (focused && !big) ? "" : undefined}
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          void draft.add(event.dataTransfer.files);
        }}
        onClick={(event) => event.target === event.currentTarget && box.current?.focus()}
        className={cn(big ? "sheet" : "box-field", "box-words glow-ring glow-short relative flex cursor-text flex-col gap-1 pt-2.5 pr-1.5 pb-1.5 pl-2")}
      >
        <div className="flex flex-col gap-2 px-1.5">
          {pictures.length > 0 && (
            <ul aria-label={t("make.box.pictures")} className="flex flex-wrap gap-2">
              {pictures.map((picture, at) => (
                <li key={at} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- It is in the page's memory, not a file. */}
                  <img src={`data:${picture.type};base64,${picture.data}`} alt={t("make.box.picture", { n: at + 1 })} className="still size-14 object-cover" />
                  <Button type="button" variant="raised" size="icon-sm" aria-label={t("make.box.removePicture")} className="absolute -top-2 -right-2 size-5" onClick={() => draft.remove(at)}>
                    <XIcon size={10} />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <ScrollArea className="max-h-[132px]">
            <SpokenField
              ref={box}
              voice={voice}
              text={text}
              lines={2}
              placeholder={placeholder}
              disabled={disabled}
              maxLength={8000}
              aria-label={t("make.box.label")}
              autoFocus={big}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={onKey}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onPaste={(event) => event.clipboardData.files.length > 0 && void draft.add(event.clipboardData.files)}
            />
          </ScrollArea>
        </div>
        <div ref={row} className="relative flex min-h-7 flex-wrap items-center gap-0.5">
          <input ref={files} type="file" accept={PICTURES.join()} multiple hidden onChange={(event) => (void draft.add(event.target.files ?? []), (event.target.value = ""))} />
          {voice.recording !== null ? (
            <VoiceStrip voice={voice} className="inset-0" />
          ) : (
            <>
              <Tip label={t("make.box.addPicture")}>
                <Button type="button" variant="quiet" size="icon-sm" disabled={disabled || pictures.length >= MOST_PICTURES} aria-label={t("make.box.addPicture")} onClick={() => files.current?.click()}>
                  <Plus size={16} />
                </Button>
              </Tip>
              <div data-choices="" className={cn("flex items-center", room === ROOM.none && "-order-1 basis-full")}>
                {claude && (
                  <ChoiceMenu
                    whole
                    choice={choice}
                    auto={{ now: !options.effort, about: t(options.effort ? "make.box.setEffort" : "make.box.autoEffort"), onAuto: () => onOptions({ ...options, effort: undefined }) }}
                    onChoice={({ model, effort }) => {
                      if (model) setUsual({ model });
                      // Another model brings an effort it can take, which counts only where you picked one.
                      if (!disabled) onOptions({ ...options, model: model ?? choice.model, effort: model && !options.effort ? undefined : effort });
                    }}
                  />
                )}
                <BoxMenu bare={room > ROOM.words} icon={ASKING[asks]} shown={t(`make.box.steps.${asks}.name`)} label={t("make.box.steps.now", { choice: t(`make.box.steps.${asks}.name`) })} disabled={disabled || busy}>
                  <Ways title={t("make.steps.label")} value={asks} ways={(["no", "yes"] as const).map((value) => ({ value, label: t(`make.box.steps.${value}.name`), about: t(`make.box.steps.${value}.about`) }))} onChoose={(value) => onOptions({ ...options, auto: value === "no" })} />
                </BoxMenu>
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-1 pl-1">
                <MicButton voice={voice} disabled={busy || disabled} />
                <SendButton stops={busy} onStop={onStop} disabled={!busy && (disabled || sending || (!text.trim() && pictures.length === 0))} />
              </div>
            </>
          )}
        </div>
      </form>
      <ErrorNote>{voiceProblem(voice)}</ErrorNote>
    </div>
  );
}

/** What the row under your words has room for: all its words, those of the model alone, or not even them, and the model has a row of its own. */
const ROOM = { words: 0, model: 1, none: 2 } as const;
/** The gap between two things of that row, and a button with only its icon, in pixels. */
const [GAP, ICON] = [2, 28];
/** How much room the row has, measured before it is drawn, whichever model is chosen. `shown` names the words that go first: others are as wide as they are. */
function useRoom(row: RefObject<HTMLDivElement | null>, shown: string): number {
  const [room, setRoom] = useState<number>(ROOM.words);
  /** How wide the button whose words go first is with them. */
  const whole = useRef<Record<string, number>>({});
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const measure = () => {
      const choices = element.querySelector<HTMLElement>("[data-choices]");
      const ask = choices?.lastElementChild as HTMLElement | null | undefined;
      if (!choices || !ask) return;
      if (room === ROOM.words) whole.current[shown] = ask.offsetWidth;
      const beside = ([...element.children] as HTMLElement[]).filter((cell) => cell !== choices && cell.offsetWidth > 0);
      const model = ([...choices.children] as HTMLElement[]).reduce((sum, cell) => sum + (cell === ask ? 0 : cell.offsetWidth), 0);
      const least = beside.reduce((sum, cell) => sum + cell.offsetWidth + GAP, model);
      const fits = (wide: number | undefined) => wide === undefined || least + wide <= element.clientWidth;
      setRoom(fits(whole.current[shown]) ? ROOM.words : fits(room === ROOM.words ? ICON : ask.offsetWidth) ? ROOM.model : ROOM.none);
    };
    measure();
    const watch = new ResizeObserver(measure);
    for (const cell of [element, ...element.querySelectorAll("[data-choices] > *")]) watch.observe(cell);
    return () => watch.disconnect();
  }, [row, room, shown]);
  return room;
}

/** The picture at the size the AI sees it, as JPEG. */
async function smaller(file: File): Promise<Picture> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, SIDE / Math.max(image.width, image.height));
  const canvas = new OffscreenCanvas(Math.round(image.width * scale), Math.round(image.height * scale));
  const paper = canvas.getContext("2d")!;
  // A see-through picture, such as a sketch, stands on white, not on black.
  paper.fillStyle = "white";
  paper.fillRect(0, 0, canvas.width, canvas.height);
  paper.drawImage(image, 0, 0, canvas.width, canvas.height);
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 })).arrayBuffer());
  let text = "";
  for (let at = 0; at < bytes.length; at += 32_768) text += String.fromCharCode(...bytes.subarray(at, at + 32_768));
  return { type: "image/jpeg", data: btoa(text) };
}
