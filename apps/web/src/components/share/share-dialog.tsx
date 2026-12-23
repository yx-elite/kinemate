"use client";

import { SHARE_ENDING, type VersionList, VIDEO_ENDING } from "@kinemate/schema";
import { cn } from "cn";
import { ChevronDown, FolderOpen } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { ErrorNote } from "@/components/error-note";
import { Info } from "@/components/look/parts";
import { type Choice, Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogContent, DialogHeader, DialogSheet, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { revealLabel } from "@/components/workspace-menu";
import { api } from "@/lib/api";
import { GLIDE } from "@/lib/glide";
import { FileName, FileSaved, FileSaving, FileSize, FilmMaking } from "./file-row";
import { filmAbout } from "./film-format";
import { FilmPreview, type Recorder } from "./film-preview";
import { HtmlChoices, MoreHtmlChoices } from "./html-choices";
import { LivePreview } from "./live-preview";
import { useShare } from "./use-share";
import { useVideo } from "./use-video";
import { MoreVideoChoices, VideoChoices } from "./video-choices";

type Format = "html" | "video";
const FORMATS: Choice<Format | "bucket">[] = [
  { value: "html", label: "HTML file" },
  { value: "video", label: "Video" },
  { value: "bucket", label: "Your bucket", soon: "A link from your own S3 or R2 storage" },
];

type Props = { workspaceId: string; moduleId: string; name: string; versions: VersionList | undefined; shown: string | null; /** Hears when making a video starts and ends. */ onRecording: (recording: boolean) => void };

/**
 * The window stands in the middle while Advanced is folded (481 px high), or as much higher as it
 * needs to open downward (606 px). So its top never moves, and neither does the picture.
 */
const PLACE = "max-md:top-5 md:top-[round(down,max(1.25rem,min(calc((100dvh-481px)/2),calc(100dvh-1.25rem-606px))),1px)] translate-y-0";

/**
 * The Share window: at the left what your customer gets, small and live, with the file's name under
 * it, and at the right what goes into the file. What most people never change folds open under
 * Advanced. On a phone it is one column. The buttons always stay in sight.
 */
export function ShareDialog(props: Props) {
  const main = useRef<HTMLButtonElement>(null);
  return (
    <DialogContent initialFocus={main} className={cn("sm:max-w-[672px] md:max-w-[min(960px,calc(100%-2rem))]", PLACE)}>
      <ShareForm {...props} main={main} />
    </DialogContent>
  );
}

/** What is inside the window. It is made afresh each time the window opens. `main` is its main button, which has the keyboard first, so Enter saves. */
function ShareForm({ workspaceId, moduleId, name, versions, shown, onRecording, main }: Props & { main: RefObject<HTMLButtonElement | null> }) {
  const [format, setFormat] = useState<Format>("html");
  const share = useShare({ workspaceId, moduleId, name, shown, live: versions?.live ?? null, measured: format === "html" });
  const recorder = useRef<Recorder>(null);
  const video = useVideo({ workspaceId, moduleId, share, recorder, on: format === "video" });
  const [advanced, setAdvanced] = useState(false);
  const { why, nameWrong } = share;
  const film = format === "video";
  const { saving, changed, reset, save, stopSaving } = film ? video : share;
  const cannot = film ? video.cannot : undefined;
  const making = saving.at === "saving";
  const closed = making || saving.at === "saved";
  useEffect(() => {
    onRecording(film && making);
    return () => onRecording(false);
  }, [onRecording, film, making]);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (why) share.tryAgain();
        else void save();
      }}
    >
      <DialogSheet>
        <DialogHeader>
          <DialogTitle>{saving.at === "saved" ? (film ? "Video saved" : "File saved") : "Share"}</DialogTitle>
        </DialogHeader>
        <ScrollArea fade className="max-h-[calc(100dvh-150px)]">
          <div className="grid gap-x-6 px-4 pt-3 md:grid-cols-[minmax(0,560px)_minmax(20.875rem,1fr)]">
            <div className="grid content-start gap-2 pb-2">
              {why ? (
                <NoPicture why={why} />
              ) : !film ? (
                <LivePreview share={share} />
              ) : video.set ? (
                <FilmPreview ref={recorder} workspaceId={workspaceId} moduleId={moduleId} set={video.set} video={video.choices} camera={video.camera} shots={video.shots} timing={video.timing} onTourSeconds={video.tellTourSeconds} closed={closed} />
              ) : (
                <div className="pane-cut relative aspect-video" />
              )}
              {saving.at === "saved" ? (
                <FileSaved file={saving.file} />
              ) : !making ? (
                <FileName
                  name={share.fileName}
                  ending={film ? VIDEO_ENDING : SHARE_ENDING}
                  onName={share.rename}
                  about={why ? null : film ? video.set && filmAbout(video.format, video.seconds) : share.size && <FileSize {...share.size} />}
                  wrong={nameWrong ?? cannot ?? (saving.at === "failed" ? saving.why : undefined)}
                />
              ) : film ? (
                <FilmMaking made={video.made} />
              ) : (
                <FileSaving name={`${share.fileName}${SHARE_ENDING}`} />
              )}
            </div>
            <div inert={closed} className={cn("pb-3 transition-opacity", closed && "opacity-50")}>
              <Segmented label="Share as" value={format} onChange={(next) => next !== "bucket" && setFormat(next)} choices={FORMATS} wide className="mb-2 *:px-2" />
              {film ? <VideoChoices share={share} video={video} versions={versions} /> : <HtmlChoices share={share} versions={versions} />}
              <div className="flex h-10 items-center justify-between">
                <Button type="button" variant="quiet" aria-expanded={advanced} className="-ml-2.5 gap-1.5 px-2.5 text-foreground" onClick={() => setAdvanced(!advanced)}>
                  Advanced
                  <ChevronDown className={cn("text-muted-foreground transition-transform", GLIDE, advanced && "rotate-180")} />
                  {changed > 0 && <Tag>{changed} changed</Tag>}
                </Button>
                {advanced && changed > 0 && (
                  <Button type="button" variant="link" size="sm" className="px-0" onClick={reset}>
                    Reset
                  </Button>
                )}
              </div>
              {advanced && (film ? <MoreVideoChoices share={share} video={video} /> : <MoreHtmlChoices share={share} />)}
              {share.notKept && <ErrorNote className="py-1 text-xs">{share.notKept}</ErrorNote>}
              <Private film={film} className="pt-2 sm:hidden" />
            </div>
          </div>
        </ScrollArea>
      </DialogSheet>
      <div className="flex items-center gap-2 px-2 pt-2.5 pb-1.5 max-sm:*:flex-1">
        <Private film={film} className="mr-auto pl-2 max-sm:hidden" />
        {saving.at === "saved" ? (
          <>
            <ShowInFolder workspaceId={workspaceId} file={saving.file.file} />
            <DialogClose render={<Button key="done" type="button" autoFocus />}>Done</DialogClose>
          </>
        ) : (
          <>
            {making ? (
              <Button type="button" variant="raised" onClick={stopSaving}>
                Cancel
              </Button>
            ) : (
              <DialogClose render={<Button type="button" variant="raised" />}>Cancel</DialogClose>
            )}
            <Button ref={main} type="submit" disabled={making || nameWrong !== null || cannot !== undefined}>
              {why ? "Try again" : film ? (making ? "Recording…" : "Save video") : making ? "Saving…" : "Save file"}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

/** Stands where the picture would, for a machine that can't be shared now, and says why. */
const NoPicture = ({ why }: { why: string }) => (
  <div role="status" className="slot-sm grid aspect-video place-content-center gap-1 px-6 text-center text-[13px] text-balance">
    <p className="font-medium">No picture yet</p>
    <p className="text-muted-foreground">{why}</p>
  </div>
);

/** One line about what never leaves this computer. */
const Private = ({ film, className }: { film: boolean; className: string }) => (
  <div className={cn("flex items-center gap-1 text-xs whitespace-nowrap text-muted-foreground", className)}>
    STEP file, {film ? "3D shapes" : "chat"} and part names stay with you
    <Info label="what is in the file">{film ? "A video holds pictures only." : "People who get the file can take out the 3D shapes."}</Info>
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
