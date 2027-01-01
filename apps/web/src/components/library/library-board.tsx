"use client";

import type { SampleState } from "@kinemate/schema";
import { t } from "@kinemate/words";
import { useState } from "react";
import { ErrorNote } from "@/components/error-note";
import { PageHeader } from "@/components/page/page-header";
import { WidePage } from "@/components/page/wide-page";
import { Skel } from "@/components/skel";
import { Button } from "@/components/ui/button";
import { LibraryButton, LibraryStand } from "./library-action";
import { LibraryDetails } from "./library-details";
import { SamplePicture } from "./sample-picture";
import { type LibraryNow, useLibrary } from "./use-library";

/** One part of the Library: its name, and its machines. */
type Section = { id: string; name: string; samples: SampleState[] };

/** The Library's sections, in their order. Another one is another entry here. */
const sectionsOf = (samples: SampleState[]): Section[] => [{ id: "kinemate", name: t("library.sections.kinemate"), samples }];

/** The Library: its machines as tiles, in sections, and the details of the one you click. */
export function LibraryBoard() {
  const library = useLibrary();
  const { list } = library;
  const [chosen, setChosen] = useState<string>();
  const [open, setOpen] = useState(false);
  const sections = sectionsOf(list?.samples ?? []);
  return (
    <WidePage className="shelf">
      <PageHeader title={t("library.title")} description={t("library.about")} />
      {list?.samples.length === 0 ? (
        <NoList onAgain={library.read} />
      ) : (
        <div className="flex flex-col gap-10">
          {sections.map(({ id, name, samples }) => (
            <section key={id} aria-label={name}>
              {/* One section alone needs no name over it. */}
              {sections.length > 1 && <h2 className="mb-3 text-[13px] font-medium text-muted-foreground">{name}</h2>}
              <ul aria-busy={!list} className="shelf-row gap-y-5 [--shelf-gap:12px] sm:[--shelf-gap:20px]">
                {list
                  ? samples.map((one) => (
                      <li key={one.id} className="min-w-0">
                        <LibraryTile
                          library={library}
                          one={one}
                          onDetails={() => {
                            setChosen(one.id);
                            setOpen(true);
                          }}
                        />
                      </li>
                    ))
                  : [0, 1, 2].map((at) => (
                      <li key={at} className="min-w-0">
                        <EmptyTile />
                      </li>
                    ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <LibraryDetails
        library={library}
        one={list?.samples.find(({ id }) => id === chosen)}
        open={open}
        onOpenChange={(now) => {
          setOpen(now);
          if (!now && chosen) library.stay(chosen);
        }}
      />
    </WidePage>
  );
}

/** One machine: its picture, its name, what it does, how much there is to download, and its button. A click anywhere else shows its details. Under the picture there is the same room at the left, the right and the foot. */
function LibraryTile({ library, one, onDetails }: { library: LibraryNow; one: SampleState; onDetails: () => void }) {
  return (
    <article className="module-tile h-full">
      <button type="button" aria-label={t("library.details", { name: one.name })} aria-haspopup="dialog" onClick={onDetails} className="covers cursor-pointer" />
      <SamplePicture sample={one} className="aspect-16/10" />
      <div className="flex flex-1 flex-col p-2">
        <h2 className="truncate text-sm font-semibold tracking-tight">{one.name}</h2>
        <p className="mt-0.5 line-clamp-2 text-[13px] text-pretty text-muted-foreground">{one.about}</p>
        <ErrorNote className="relative z-[2] mt-1.5 text-xs">{library.problem(one)}</ErrorNote>
        <div className="mt-auto flex items-center justify-between gap-3 pt-3">
          <LibraryStand library={library} one={one} />
          <LibraryButton library={library} one={one} variant="raised" size="sm" className="relative z-[2] shrink-0" />
        </div>
      </div>
    </article>
  );
}

/** A tile while the list is on its way. */
const EmptyTile = () => (
  <div className="module-tile">
    <span className="studio aspect-16/10" data-waits="" />
    <div className="flex flex-col gap-2.5 px-2 pt-3 pb-4.5">
      <Skel at={0} className="h-3.5 w-2/5" />
      <Skel at={0} className="h-3 w-3/5" />
      <Skel at={0} className="mt-3 h-3 w-12" />
    </div>
  </div>
);

/** In the place of the machines when there is no list: it was never read on this computer, and can't be now. */
function NoList({ onAgain }: { onAgain: () => Promise<unknown> }) {
  const [asking, setAsking] = useState(false);
  return (
    <section className="slot flex flex-col items-center gap-4 px-card py-16 text-center">
      <div className="flex flex-col gap-1.5">
        <h2 className="font-heading text-lg font-semibold tracking-tight">{t("library.offline.title")}</h2>
        <p className="max-w-[46ch] text-sm text-balance text-muted-foreground">{t("library.offline.detail")}</p>
      </div>
      <Button
        variant="raised"
        disabled={asking}
        onClick={() => {
          setAsking(true);
          void onAgain().finally(() => setAsking(false));
        }}
      >
        {t("common.tryAgain")}
      </Button>
    </section>
  );
}
