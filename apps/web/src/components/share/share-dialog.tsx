"use client";

import { SHARE_ENDING, type VersionList, VIDEO_ENDING } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { cn } from "cn";
import { ChevronDown, FolderOpen } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { SplitSheet } from "@/components/app-dialog";
import { ErrorNote } from "@/components/error-note";
import { Info } from "@/components/look/parts";
import { Reveal } from "@/components/reveal";
import { type Choice, Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogContent } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { revealLabel } from "@/components/workspace-menu";
import { api } from "@/lib/api";
import { GLIDE } from "@/lib/glide";
import { approxTime, spentTime } from "@/lib/time-left";
import { FileName, FileSaved, FileSaving, FileSize, FilmMaking } from "./file-row";
import { filmAbout } from "./film-format";
import { FilmPreview, type Recorder } from "./film-preview";
import { HtmlChoices, MoreHtmlChoices } from "./html-choices";
import { LivePreview } from "./live-preview";
import { useShare } from "./use-share";
import { useVideo } from "./use-video";
import { MoreVideoChoices, VideoChoices } from "./video-choices";

type Format = "html" | "video";
const formats = (): Choice<Format | "bucket">[] => [
  { value: "html", label: t("share.format.html") },
  { value: "video", label: t("share.format.video"), guide: "video" },
  { value: "bucket", label: t("share.format.bucket"), soon: t("share.format.bucketAbout") },
];

export type CloseAttempt = (reason: "escape-key" | "close-press") => void;

type Props = { workspaceId: string; moduleId: string; name: string; versions: VersionList | undefined; shown: string | null; /** The parts you hid for yourself on the stage. */ hid: readonly string[]; /** The open cycle on the stage, which a video shows at first. */ on?: string; /** Hears when making a video starts and ends. */ onRecording: (recording: boolean) => void; /** Receives X and Escape attempts while recording. */ closeAttemptRef: RefObject<CloseAttempt | null> };

/**
 * The Share window: at the left what your customer gets, live and as big as the window allows, and at the right what goes into
 * the file. What most people never change folds open under Advanced, and that side scrolls, so the window keeps its size. The
 * foot saves: the file's name, or how far it is, and the buttons. On a phone the picture stands under the title.
 */
export function ShareDialog(props: Props) {
  const main = useRef<HTMLButtonElement>(null);
  return (
    <DialogContent initialFocus={main} className="sm:max-w-[min(960px,calc(100%-2rem))]">
      <ShareForm {...props} main={main} />
    </DialogContent>
  );
}

/** What is inside the window. It is made afresh each time the window opens. `main` is its main button, which has the keyboard first, so Enter saves. */
function ShareForm({ workspaceId, moduleId, name, versions, shown, hid, on, onRecording, closeAttemptRef, main }: Props & { main: RefObject<HTMLButtonElement | null> }) {
  const [format, setFormat] = useState<Format>("html");
  const share = useShare({ workspaceId, moduleId, name, shown, live: versions?.live ?? null, hid, on, measured: format === "html" });
  const recorder = useRef<Recorder>(null);
  const video = useVideo({ workspaceId, moduleId, share, recorder, on: format === "video" });
  const [advanced, setAdvanced] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const { why, nameWrong } = share;
  const film = format === "video";
  const { saving, changed, reset, save, stopSaving } = film ? video : share;
  const { cannot } = film ? video : share;
  const making = saving.at === "saving";
  const closed = making || saving.at === "saved";
  const confirmingStop = confirmStop && making;
  const shouldConfirm = film && making && video.made.workedMs >= 15_000;
  const askStop = () => {
    if (shouldConfirm) setConfirmStop(true);
    else stopSaving();
  };
  useEffect(() => {
    onRecording(film && making);
    return () => onRecording(false);
  }, [onRecording, film, making]);
  useEffect(() => {
    closeAttemptRef.current = (reason) => {
      if (confirmingStop && reason === "escape-key") setConfirmStop(false);
      else askStop();
    };
    return () => {
      closeAttemptRef.current = null;
    };
  });
  useEffect(() => {
    if (!shouldConfirm) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [shouldConfirm]);

  const videoAbout = () => {
    if (!video.set) return null;
    const base = filmAbout(video.format, video.seconds);
    if (!video.style.isRays) return base;
    if (video.estimate.state === "estimating") {
      return (
        <span>
          {base} · <span className="opacity-65">{t("share.video.estimating", { done: video.estimate.done, all: video.estimate.all })}</span>
        </span>
      );
    }
    if (video.estimate.state === "ready") return `${base} · ${approxTime(video.estimate.seconds)}`;
    return base;
  };
  const videoHint =
    film && video.hint ? (
      <p className="mt-1 pl-0.5 text-xs tabular-nums">
        <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs font-medium text-muted-foreground hover:text-foreground" onClick={() => video.choose(video.hint!.change)}>
          {t(`share.video.${video.hint.key}`, { time: approxTime(video.hint.nextSeconds) })}
        </Button>
      </p>
    ) : null;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        // A recording that failed while it asked must not ask again at once.
        setConfirmStop(false);
        if (why) share.tryAgain();
        else void save();
      }}
    >
      <SplitSheet
        className="h-[min(500px,100dvh-7rem)] max-sm:h-[calc(100dvh-12rem)] sm:grid-cols-[minmax(0,1fr)_minmax(0,352px)]"
        title={saving.at === "saved" ? t(film ? "share.window.videoSaved" : "share.window.fileSaved") : t("share.window.title")}
        side={
          <div className="dialog-side max-sm:aspect-video">
            {why ? (
              <NoPicture why={why} />
            ) : !film ? (
              <LivePreview share={share} />
            ) : (
              video.set && video.camera && <FilmPreview ref={recorder} workspaceId={workspaceId} moduleId={moduleId} set={video.set} video={video.choices} style={video.style.shown} onPlain={video.tellPlain} onReady={video.tellReady} camera={video.camera} timing={video.timing} onTourSeconds={video.tellTourSeconds} closed={closed} />
            )}
          </div>
        }
      >
        <ScrollArea fade className="flex-1">
          <div inert={closed} className={cn("px-4 pt-3 pb-3 transition-opacity", closed && "opacity-50")}>
            <Segmented label={t("share.format.name")} value={format} onChange={(next) => next !== "bucket" && setFormat(next)} choices={formats()} wide className="mb-2 *:px-2" />
            {film ? <VideoChoices share={share} video={video} versions={versions} /> : <HtmlChoices share={share} versions={versions} />}
            <div className="flex h-10 items-center justify-between">
              <Button type="button" variant="quiet" aria-expanded={advanced} className="-ml-2.5 gap-1.5 px-2.5 text-foreground" onClick={() => setAdvanced(!advanced)}>
                {t("share.advanced.name")}
                <ChevronDown className={cn("text-muted-foreground transition-transform", GLIDE, advanced && "rotate-180")} />
                {changed > 0 && <Tag>{t("share.advanced.changed", { count: changed })}</Tag>}
              </Button>
              {advanced && changed > 0 && (
                <Button type="button" variant="link" size="sm" className="px-0" onClick={reset}>
                  {t("share.advanced.reset")}
                </Button>
              )}
            </div>
            <Reveal show={advanced}>{film ? <MoreVideoChoices share={share} video={video} /> : <MoreHtmlChoices share={share} />}</Reveal>
            {share.notKept && <ErrorNote className="py-1 text-xs">{share.notKept}</ErrorNote>}
          </div>
        </ScrollArea>
        <Private film={film} />
      </SplitSheet>
      <div className="flex items-center gap-2 px-2 pt-2.5 pb-1.5 max-sm:grid max-sm:grid-cols-2">
        {confirmingStop ? (
          <>
            <div role="status" className="mr-4 flex min-h-8 min-w-0 flex-1 flex-wrap items-center gap-x-2 pl-1 text-[13px] tabular-nums max-sm:col-span-2 max-sm:mr-0">
              <span className="font-medium text-foreground">{t("share.video.stopTitle")}</span>
              <span className="text-muted-foreground">{t("share.video.stopBody", { spent: spentTime(video.made.workedMs / 1000) })}</span>
            </div>
            <Button type="button" variant="raised" autoFocus onClick={() => setConfirmStop(false)}>
              {t("share.video.keepGoing")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                setConfirmStop(false);
                stopSaving();
              }}
            >
              {t("share.video.stopConfirm")}
            </Button>
          </>
        ) : (
          <>
            <div className="mr-4 min-w-0 flex-1 max-sm:col-span-2 max-sm:mr-0">
              {saving.at === "saved" ? (
                <FileSaved file={saving.file} />
              ) : !making ? (
                <FileName
                  name={share.fileName}
                  ending={film ? VIDEO_ENDING : SHARE_ENDING}
                  onName={share.rename}
                  about={why ? null : film ? videoAbout() : share.size && <FileSize {...share.size} />}
                  wrong={nameWrong ?? cannot ?? (saving.at === "failed" ? saving.why : undefined)}
                  hint={why ? null : videoHint}
                />
              ) : film ? (
                <FilmMaking made={video.made} rays={video.style.isRays} />
              ) : (
                <FileSaving name={`${share.fileName}${SHARE_ENDING}`} />
              )}
            </div>
            {saving.at === "saved" ? (
              <>
                <ShowInFolder workspaceId={workspaceId} file={saving.file.file} />
                <DialogClose render={<Button key="done" type="button" autoFocus />}>{t("common.done")}</DialogClose>
              </>
            ) : (
              <>
                {making ? (
                  <Button type="button" variant="raised" onClick={askStop}>
                    {t("common.cancel")}
                  </Button>
                ) : (
                  <DialogClose render={<Button type="button" variant="raised" />}>{t("common.cancel")}</DialogClose>
                )}
                <Button ref={main} data-guide={film && !why ? "save-video" : undefined} type="submit" disabled={making || nameWrong !== undefined || cannot !== undefined}>
                  {why ? t("common.tryAgain") : film ? t(making ? "share.window.recording" : "share.window.saveVideo") : t(making ? "share.window.saving" : "share.window.saveFile")}
                </Button>
              </>
            )}
          </>
        )}
      </div>
    </form>
  );
}

/** Stands where the picture would, for a machine that can't be shared now, and says why. */
const NoPicture = ({ why }: { why: string }) => (
  <div role="status" className="grid size-full place-content-center gap-1 px-6 text-center text-[13px] text-balance">
    <p className="font-medium">{t("share.window.noPicture")}</p>
    <p className="text-muted-foreground">{why}</p>
  </div>
);

/** One line about what never leaves this computer. */
const Private = ({ film }: { film: boolean }) => (
  <div className="flex shrink-0 items-center gap-1 px-4 pt-1.5 pb-2.5 text-xs text-muted-foreground">
    {t(film ? "share.private.video" : "share.private.html")}
    <Info label={t("share.private.info")}>{t(film ? "share.private.videoInfo" : "share.private.htmlInfo")}</Info>
  </div>
);

function ShowInFolder({ workspaceId, file }: { workspaceId: string; file: string }) {
  const show = () => api.post(`workspaces/${workspaceId}/exports/show`, z.null(), { file }).catch((failure: Error) => toast.error(failure.message));
  return (
    <Button type="button" variant="raised" onClick={() => void show()}>
      <FolderOpen />
      {revealLabel()}
    </Button>
  );
}
