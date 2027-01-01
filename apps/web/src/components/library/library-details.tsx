"use client";

import type { SampleState } from "@kinemate/schema";
import { numberText, t } from "@kinemate/words";
import { AppDialog, DialogHeading } from "@/components/app-dialog";
import { DeleteButton } from "@/components/delete-button";
import { ErrorNote } from "@/components/error-note";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogFooter, DialogSheet } from "@/components/ui/dialog";
import { fileSize } from "@/lib/file-size";
import { cn } from "cn";
import { LibraryButton, LibraryStand } from "./library-action";
import { SamplePicture } from "./sample-picture";
import type { LibraryNow } from "./use-library";

/** One machine of the Library: a big picture, what it does, its facts and tags, who made it, and its button. */
export function LibraryDetails({ library, one, open, onOpenChange }: { library: LibraryNow; one?: SampleState; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <AppDialog size="list" open={open && one !== undefined} onOpenChange={onOpenChange}>
      {() => one && <Details library={library} one={one} />}
    </AppDialog>
  );
}

function Details({ library, one }: { library: LibraryNow; one: SampleState }) {
  const stand = library.stand(one);
  return (
    <>
      <DialogSheet>
        <DialogHeading title={one.name} description={one.about} />
        <DialogBody className="grid-cols-[minmax(0,1fr)] gap-4">
          {/* A list from before has no pictures, and a big empty place says nothing. */}
          {one.picture && <SamplePicture sample={one} className="aspect-16/10" />}
          {one.tags.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {one.tags.map(({ sort, id, name }) => (
                <li key={`${sort} ${id}`} className="flex">
                  <Tag>{name}</Tag>
                </li>
              ))}
            </ul>
          )}
          <Facts one={one} />
          <ErrorNote>{library.problem(one)}</ErrorNote>
        </DialogBody>
      </DialogSheet>
      {/* One row, on a phone too. The same room at the left, the right and the foot, as on the tile. */}
      <DialogFooter className="flex-row items-center pb-2">
        {(stand === "here" || stand === "update") && (
          <DeleteButton
            label={t("library.remove.name")}
            words
            className="-ml-2 px-2"
            title={t("library.remove.title")}
            submitLabel={t("library.remove.submit")}
            done={t("library.remove.done")}
            onDelete={() => library.remove(one)}
          >
            {t("library.remove.text", { size: fileSize(one.unpacked) })}
          </DeleteButton>
        )}
        {stand === "here" ? (
          <span className="flex-1" />
        ) : (
          // Three buttons leave no room for words on a phone. The tile says them too.
          <span className={cn("flex min-w-0 flex-1", stand === "update" && "max-sm:invisible")}>
            <LibraryStand library={library} one={one}>
              {stand === "download" ? t("guide.start.size", { size: fileSize(one.size) }) : undefined}
            </LibraryStand>
          </span>
        )}
        {/* The edition that is here opens too, while a newer one waits. */}
        {stand === "update" && (
          <Button type="button" variant="raised" onClick={() => void library.open(one)}>
            {t("library.open")}
          </Button>
        )}
        <LibraryButton library={library} one={one} variant={stand === "downloading" ? "raised" : "default"} />
      </DialogFooter>
    </>
  );
}

/** What a machine has of motion. How many says something only when there is more than one. */
function motionWords({ motions = 0, guide }: SampleState) {
  if (motions > 1) return t("library.facts.motions", { count: motions });
  return motions === 1 ? t("library.facts.included") : guide ? t("library.facts.inGuide") : t("library.facts.none");
}

/** What there is to know of a machine, in two columns. A fact the list doesn't have is not there. */
function Facts({ one }: { one: SampleState }) {
  const facts: [string, string | undefined][] = [
    [t("library.facts.model"), one.model],
    [t("library.facts.author"), one.author],
    [t("library.facts.parts"), one.parts === undefined ? undefined : numberText(one.parts)],
    // "CC-BY-4.0" is how the list names it, "CC BY 4.0" how people do.
    [t("library.facts.licence"), one.licence?.replaceAll("-", " ")],
    [t("library.facts.motion"), motionWords(one)],
    [t("library.facts.edition"), numberText(one.edition)],
    [t("library.facts.onDisk"), fileSize(one.unpacked)],
    // Not every machine has more than one, so this is the last.
    [t("library.facts.designs"), one.designs === undefined ? undefined : t("library.facts.compare", { count: one.designs })],
  ];
  return (
    <dl className="grid gap-x-10 gap-y-2 text-[13px] sm:grid-cols-2">
      {facts.map(
        ([name, value]) =>
          value !== undefined && (
            <div key={name} className="flex gap-4">
              <dt className="shrink-0 text-muted-foreground">{name}</dt>
              <dd data-says={value} className="min-w-0 flex-1 truncate text-right font-medium tabular-nums">
                {value}
              </dd>
            </div>
          ),
      )}
    </dl>
  );
}
