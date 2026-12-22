"use client";

import { SHARE_ENDING, type VersionList } from "@kinemate/schema";
import { cn } from "cn";
import { ChevronDown, FolderOpen } from "lucide-react";
import { type RefObject, useRef, useState } from "react";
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
import { FileName, FileSaved, FileSaving } from "./file-row";
import { HtmlChoices, MoreHtmlChoices } from "./html-choices";
import { LivePreview } from "./live-preview";
import { useShare } from "./use-share";

const FORMATS: Choice<string>[] = [
  { value: "html", label: "HTML file" },
  { value: "video", label: "Video", soon: "A film of the cycle" },
  { value: "bucket", label: "Your bucket", soon: "A link from your own S3 or R2 storage" },
];

type Props = { workspaceId: string; moduleId: string; name: string; versions: VersionList | undefined; shown: string | null };

/**
 * The window stands in the middle while Advanced is folded (481 px high), or as much higher as it
 * needs to open downward (606 px). So its top never moves, and neither does the picture.
 */
const PLACE = "max-md:top-5 md:top-[round(down,max(1.25rem,min(calc((100dvh-481px)/2),calc(100dvh-1.25rem-606px))),1px)] translate-y-0";

/**
 * The Share window: at the left the customer's page itself, small and live, with the file's name under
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
function ShareForm({ workspaceId, moduleId, name, versions, shown, main }: Props & { main: RefObject<HTMLButtonElement | null> }) {
  const share = useShare({ workspaceId, moduleId, name, shown, live: versions?.live ?? null });
  const [advanced, setAdvanced] = useState(false);
  const { saving, why, changed, nameWrong } = share;
  const closed = saving.at === "saving" || saving.at === "saved";
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (why) share.tryAgain();
        else void share.save();
      }}
    >
      <DialogSheet>
        <DialogHeader>
          <DialogTitle>{saving.at === "saved" ? "File saved" : "Share"}</DialogTitle>
        </DialogHeader>
        <ScrollArea fade className="max-h-[calc(100dvh-150px)]">
          <div className="grid gap-x-6 px-4 pt-3 md:grid-cols-[minmax(0,560px)_minmax(20.875rem,1fr)]">
            <div className="grid content-start gap-2 pb-2">
              <LivePreview share={share} />
              {saving.at === "saved" ? (
                <FileSaved file={saving.file} />
              ) : saving.at === "saving" ? (
                <FileSaving name={`${share.fileName}${SHARE_ENDING}`} />
              ) : (
                <FileName name={share.fileName} ending={SHARE_ENDING} onName={share.rename} size={why ? undefined : share.size} wrong={nameWrong ?? (saving.at === "failed" ? saving.why : undefined)} />
              )}
            </div>
            <div inert={closed} className={cn("pb-3 transition-opacity", closed && "opacity-50")}>
              <Segmented label="Share as" value="html" onChange={() => undefined} choices={FORMATS} wide className="mb-2 *:px-2" />
              <HtmlChoices share={share} versions={versions} />
              <div className="flex h-10 items-center justify-between">
                <Button type="button" variant="quiet" aria-expanded={advanced} className="-ml-2.5 gap-1.5 px-2.5 text-foreground" onClick={() => setAdvanced(!advanced)}>
                  Advanced
                  <ChevronDown className={cn("text-muted-foreground transition-transform", GLIDE, advanced && "rotate-180")} />
                  {changed > 0 && <Tag>{changed} changed</Tag>}
                </Button>
                {advanced && changed > 0 && (
                  <Button type="button" variant="link" size="sm" className="px-0" onClick={share.reset}>
                    Reset
                  </Button>
                )}
              </div>
              {advanced && <MoreHtmlChoices share={share} />}
              {share.notKept && <ErrorNote className="py-1 text-xs">{share.notKept}</ErrorNote>}
              <Private className="pt-2 sm:hidden" />
            </div>
          </div>
        </ScrollArea>
      </DialogSheet>
      <div className="flex items-center gap-2 px-2 pt-2.5 pb-1.5 max-sm:*:flex-1">
        <Private className="mr-auto pl-2 max-sm:hidden" />
        {saving.at === "saved" ? (
          <>
            <ShowInFolder workspaceId={workspaceId} file={saving.file.file} />
            <DialogClose render={<Button key="done" type="button" autoFocus />}>Done</DialogClose>
          </>
        ) : (
          <>
            {saving.at === "saving" ? (
              <Button type="button" variant="raised" onClick={share.stopSaving}>
                Cancel
              </Button>
            ) : (
              <DialogClose render={<Button type="button" variant="raised" />}>Cancel</DialogClose>
            )}
            <Button ref={main} type="submit" disabled={saving.at === "saving" || nameWrong !== null}>
              {saving.at === "saving" ? "Saving…" : why ? "Try again" : "Save file"}
            </Button>
          </>
        )}
      </div>
    </form>
  );
}

/** One line about what never leaves this computer. */
const Private = ({ className }: { className: string }) => (
  <div className={cn("flex items-center gap-1 text-xs whitespace-nowrap text-muted-foreground", className)}>
    STEP file, chat and part names stay with you
    <Info label="what is in the file">People who get the file can take out the 3D shapes.</Info>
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
