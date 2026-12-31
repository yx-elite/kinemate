"use client";

import { filmOf, type Tour, type TourLook } from "@kinemate/schema";
import { sentences, t } from "@kinemate/words";
import { ChartNoAxesGantt, ChevronDown, Clapperboard, Copy, FastForward, MessageCircle, Pencil, Plus, Repeat, SquareDashed, Star, Trash2, Type } from "lucide-react";
import { type RefObject, useState } from "react";
import { toast } from "sonner";
import { AppDialog } from "@/components/app-dialog";
import { DeleteForm } from "@/components/delete-form";
import { Entries, type MenuEntry } from "@/components/model/part-menu";
import { Tag } from "@/components/tag";
import { TOUR_LOOKS } from "@/components/tour/tour-meta";
import { hiddenInTour } from "@/components/tour/film-hiding";
import type { FilmHidingState } from "@/components/tour/use-film-hiding";
import type { Showcase } from "@/components/tour/use-showcase";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuCheckItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { tourName } from "@/lib/tours";
import { fixed } from "./words";

type Props = {
  showcase: Showcase;
  /** What its film hides, and the way to a list of all of it. */
  film: FilmHidingState;
  onFindHidden?: () => void;
  /** Whether this window builds, and whether you change the shots of the open tour in it now. */
  canEdit: boolean;
  edits: boolean;
  onAddCycle: () => void;
  /** Asks Kinora for a tour, in the chat. */
  onAsk?: () => void;
  /** Puts a field in place of the name of the tour `id`, to type over it. */
  onRename: (id: string) => void;
  button: RefObject<HTMLButtonElement | null>;
};

/** What the dialog says of the tour it deletes. It is kept, as the tour is gone while the dialog still fades out. */
type Asked = { id: string; name: string; shots: number; /** The one that is the main tour then, if this one is. */ nextMain?: string };

/**
 * The name of the open tour, and the menu it opens: all tours, to open another one, a way to add one, and
 * what you can do with the open one, such as have its film hide other parts. Someone who only watches looks at the tours and plays them, and sees
 * no menu while there is only one.
 */
export function TourMenu({ showcase, film, onFindHidden, canEdit, edits, onAddCycle, onAsk, onRename, button }: Props) {
  const { all, tour, timing } = showcase;
  const [asked, setAsked] = useState<Asked>();
  const [asking, setAsking] = useState(false);
  if (asking && !edits) setAsking(false);
  const name = tourName(tour);
  const isMain = tour === all[0];
  if (!canEdit && all.length === 1) return <span className="-ml-1 truncate text-(length:--fs-note) font-semibold">{name}</span>;

  const facts = ({ id }: Tour) => {
    const shots = showcase.lineOf(id);
    const count = t("counts.shots", { count: shots.length });
    return shots.length > 0 ? `${t("when.seconds", { seconds: fixed(filmOf(shots, timing).length, 0) })} · ${count}` : count;
  };
  /** Adds a tour, with its name to type over. */
  const added = (id: string | undefined) => id && onRename(id);
  const newTour: MenuEntry[] = [
    { label: t("timeline.camera.newCopy"), icon: Copy, onClick: () => added(showcase.addCopy()) },
    { label: t("timeline.camera.newMade"), icon: ChartNoAxesGantt, onClick: () => added(showcase.addMade()) },
    { label: t("timeline.camera.newEmpty"), icon: SquareDashed, onClick: () => added(showcase.addEmpty()) },
    ...(onAsk ? (["line", { label: t("timeline.camera.newAsked"), icon: MessageCircle, onClick: onAsk }] as const) : []),
  ];
  const ask = () => {
    setAsked({ id: tour.id, name, shots: showcase.shots.length, ...(isMain && { nextMain: tourName(all[1]!) }) });
    setAsking(true);
  };
  const hidden = hiddenInTour(film, edits, onFindHidden);
  const entries: MenuEntry[] = [
    ...(canEdit ? [{ label: t("timeline.camera.newTour"), icon: Plus, sub: newTour }] : []),
    "line",
    { label: t("timeline.camera.playTour"), icon: FastForward, shortcut: "tour", disabled: showcase.shots.length === 0, onClick: () => showcase.play() },
    { label: t("timeline.camera.words"), icon: Type, detail: t(`tour.looks.${showcase.look}`), sub: TOUR_LOOKS.map((value) => ({ id: value, label: t(`tour.looks.${value}`), on: value === showcase.look })), onSub: (look) => showcase.changeLook(look as TourLook) },
    ...(canEdit
      ? ([
          { label: t("timeline.camera.addCycle"), icon: Repeat, disabled: !edits, onClick: onAddCycle },
          hidden,
          "line",
          { label: t("common.rename"), icon: Pencil, onClick: () => onRename(tour.id) },
          ...(all.length > 1
            ? ([
                { label: t("timeline.camera.setMain"), icon: Star, disabled: isMain, onClick: () => showcase.setMain(tour.id) },
                { label: t("timeline.camera.deleteTour.menu"), icon: Trash2, disabled: !edits, onClick: ask },
              ] as const)
            : []),
        ] as const)
      : [hidden]),
  ];
  return (
    <>
      <DropdownMenu>
        {/* Its words stand where those of the rows under it do. */}
        <DropdownMenuTrigger render={<Button ref={button} variant="quiet" size="sm" data-says={name} aria-label={t("shell.chosen", { label: t("timeline.camera.tours"), choice: name })} className="group -ml-2.5 min-w-0 shrink gap-0.5 pr-1 pl-1.5 text-(length:--fs-note) font-semibold text-foreground" />}>
          <span className="truncate">{name}</span>
          <ChevronDown aria-hidden className="size-3 text-muted-foreground transition-transform duration-200 group-aria-expanded:rotate-180" />
        </DropdownMenuTrigger>
        {/* The field that comes in place of the button keeps the focus. */}
        <DropdownMenuContent side="top" finalFocus={() => button.current ?? false} aria-label={t("timeline.camera.tours")} className="w-76">
          <DropdownMenuRadioGroup aria-label={t("timeline.camera.tours")} value={tour.id} onValueChange={showcase.open}>
            {all.map((one, at) => (
              <DropdownMenuCheckItem key={one.id} value={one.id} detail={facts(one)}>
                <Clapperboard aria-hidden />
                <span data-says={tourName(one)} className="truncate">
                  {tourName(one)}
                </span>
                {at === 0 && all.length > 1 && <Tag>{t("timeline.camera.main")}</Tag>}
              </DropdownMenuCheckItem>
            ))}
          </DropdownMenuRadioGroup>
          <Entries entries={entries} />
        </DropdownMenuContent>
      </DropdownMenu>
      <AppDialog open={asking} onOpenChange={setAsking}>
        {(close) =>
          asked && (
            <DeleteForm
              title={t("timeline.camera.deleteTour.title", { tour: asked.name })}
              description={t("timeline.camera.deleteTour.about", { count: asked.shots })}
              submitLabel={t("timeline.camera.deleteTour.action")}
              onDelete={async () => {
                showcase.remove(asked.id);
                return () => {
                  close();
                  toast.success(t("timeline.camera.deleteTour.done", { tour: asked.name }));
                };
              }}
            >
              {sentences([t("timeline.camera.deleteTour.what"), asked.nextMain && t("timeline.camera.deleteTour.nextMain", { tour: asked.nextMain })])}
            </DeleteForm>
          )
        }
      </AppDialog>
    </>
  );
}
