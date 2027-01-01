"use client";

import { CYCLE_NAME_MAX } from "@kinemate/schema";
import { sentences, t } from "@kinemate/words";
import { cn } from "cn";
import { ArrowLeft, ArrowRight, ChevronDown, Copy, MessageCircle, Pencil, Plus, SquareDashed, SquareStack, Star, Trash2 } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import { type CSSProperties, type Ref, useRef, useState } from "react";
import { AppDialog } from "@/components/app-dialog";
import { DeleteForm } from "@/components/delete-form";
import { Entries, type MenuAnchor, type MenuEntry, PartMenu } from "@/components/model/part-menu";
import { Tool } from "@/components/model/stage-tools";
import type { Cycles, NamedCycle } from "@/components/motion/use-cycles";
import { RenameField } from "@/components/rename-field";
import { FLUID } from "@/components/reveal";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useLongPress } from "@/hooks/use-long-press";
import { useMedia } from "@/hooks/use-media";
import { round } from "./words";

/** How tall the row of cycles is, in pixels: higher for a finger. `timeline.css` has the same numbers. */
const STRIP = { fine: 28, coarse: 36 };
export const useStripHeight = () => (useMedia("(pointer: coarse)", false) ? STRIP.coarse : STRIP.fine);

type Props = {
  cycles: Cycles;
  /** Whether the open cycle shows a draft or a change of Kinora's that waits: a copy would leave it out. */
  waits: boolean;
  /** Begins a message to Kinora about the new, empty cycle that is open then. */
  onAsk?: () => void;
};

/** The rows that add a cycle. */
const addRows = ({ cycles, waits, onAsk }: Props): MenuEntry[] => [
  { label: t("timeline.cycles.newCopy"), icon: Copy, disabled: cycles.full || waits || !cycles.open, onClick: () => cycles.open && cycles.addCopy(cycles.open.id) },
  { label: t("timeline.cycles.newEmpty"), icon: SquareDashed, disabled: cycles.full, onClick: cycles.addEmpty },
  ...(onAsk
    ? ([
        "line",
        {
          label: t("timeline.cycles.newAsked"),
          icon: MessageCircle,
          disabled: cycles.full,
          onClick: () => {
            if (!cycles.addEmpty()) return;
            cycles.setNaming(null);
            onAsk();
          },
        },
      ] as const)
    : []),
];

/**
 * The cycles of a module with several, as the last row of the timeline. A click opens one, a right-click, a long press or the
 * arrow on the open one is its menu, a double-click writes over its name, a drag with the mouse puts it in another place, and
 * **+** adds one. Whoever only watches switches too. `names` is how wide the names of the rows over it are, or null on a phone.
 */
export function CycleStrip({ names, canEdit, className, style, ...adds }: Props & { names: number | null; canEdit: boolean; className?: string; style?: CSSProperties }) {
  const { cycles } = adds;
  const { all, open, naming, setNaming } = cycles;
  const [menu, setMenu] = useState<{ id: string; at: MenuAnchor } | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  /** The order while one is in your hand. */
  const [dragged, setDragged] = useState<readonly string[] | null>(null);
  const shown = dragged ? dragged.flatMap((id) => all.find((cycle) => cycle.id === id) ?? []) : all;
  const [asked, setAsked] = useState<{ cycle: NamedCycle; nextMain?: string }>();
  const [asking, setAsking] = useState(false);
  const rowsOf = (cycle: NamedCycle): MenuEntry[] => {
    const at = all.indexOf(cycle);
    return [
      { label: t("common.rename"), icon: Pencil, onClick: () => setNaming(cycle.id) },
      { label: t("timeline.cycles.duplicate"), icon: Copy, disabled: cycles.full || (adds.waits && cycle === open), onClick: () => cycles.addCopy(cycle.id) },
      "line",
      { label: t("timeline.cycles.setMain"), icon: Star, disabled: at === 0, onClick: () => cycles.place(cycle.id, 0) },
      { label: t("timeline.cycles.moveLeft"), icon: ArrowLeft, disabled: at <= 0, onClick: () => cycles.place(cycle.id, at - 1) },
      { label: t("timeline.cycles.moveRight"), icon: ArrowRight, disabled: at === all.length - 1, onClick: () => cycles.place(cycle.id, at + 1) },
      "line",
      {
        label: t("timeline.cycles.delete.menu"),
        icon: Trash2,
        onClick: () => {
          setAsked({ cycle, ...(at === 0 && { nextMain: all[1]?.name }) });
          setAsking(true);
        },
      },
    ];
  };
  const about = all.find(({ id }) => id === menu?.id);
  return (
    <div style={style} className={cn("cycle-strip", className)}>
      <div style={names === null ? undefined : { width: names }} className="flex h-full shrink-0 items-center gap-2 border-r px-3 text-(length:--fs-note) font-semibold">
        <SquareStack aria-hidden className="size-3.5 text-muted-foreground" />
        {t("timeline.cycles.name")}
        <span className="-ml-0.5 font-normal text-muted-foreground tabular-nums">{all.length}</span>
      </div>
      <ScrollArea className="min-w-0 flex-initial" viewportClassName="flex h-6 items-center pointer-coarse:h-8">
        <Reorder.Group
          as="div"
          axis="x"
          role="tablist"
          aria-label={t("timeline.cycles.name")}
          values={shown.map(({ id }) => id)}
          onReorder={(next) => setDragged(next as string[])}
          // A tab that slides to its place sticks out for a moment: cut off here, it is nothing to scroll to.
          className="flex flex-none items-center gap-0.5 overflow-x-clip px-0.5"
        >
          {shown.map((cycle) => {
            const on = cycle === open;
            if (cycle.id === naming) {
              return (
                <RenameField
                  key={cycle.id}
                  label={t("timeline.cycles.newNameOf", { cycle: cycle.name })}
                  name={cycle.name}
                  maxLength={CYCLE_NAME_MAX}
                  back={back}
                  className="h-5.5 w-36 px-2 pointer-coarse:h-7 text-(length:--fs-note) md:text-(length:--fs-note)"
                  onDone={(name) => {
                    setNaming(null);
                    if (name) cycles.rename(cycle.id, name);
                  }}
                />
              );
            }
            return (
              <CycleTab
                key={cycle.id}
                cycle={cycle}
                main={cycle === all[0]}
                open={on}
                canEdit={canEdit}
                back={on ? back : undefined}
                onOpen={() => cycles.choose(cycle.id)}
                onName={() => setNaming(cycle.id)}
                onMenu={(at) => setMenu({ id: cycle.id, at })}
                onGrab={() => setDragged(all.map(({ id }) => id))}
                onDrop={() => {
                  const at = dragged?.indexOf(cycle.id) ?? -1;
                  if (at >= 0) cycles.place(cycle.id, at);
                  setDragged(null);
                }}
              />
            );
          })}
        </Reorder.Group>
      </ScrollArea>
      {canEdit && (
        <DropdownMenu>
          <Tool label={t("timeline.cycles.add")} render={<DropdownMenuTrigger render={<Button variant="quiet" size="icon-sm" className="size-5.5 pointer-coarse:size-8" />} />}>
            <Plus />
          </Tool>
          <AddMenu {...adds} />
        </DropdownMenu>
      )}
      <PartMenu anchor={menu?.at ?? null} title={about?.name} entries={about ? rowsOf(about) : []} onClose={() => setMenu(null)} />
      <AppDialog open={asking} onOpenChange={setAsking}>
        {(close) =>
          asked && (
            <DeleteForm
              title={t("timeline.cycles.delete.title", { cycle: asked.cycle.name })}
              description={t("timeline.cycles.delete.about", { count: asked.cycle.steps })}
              submitLabel={t("timeline.cycles.delete.action")}
              onDelete={async () => {
                cycles.remove(asked.cycle.id);
                return close;
              }}
            >
              {sentences([t("timeline.cycles.delete.what"), asked.nextMain && t("timeline.cycles.delete.nextMain", { cycle: asked.nextMain })])}
            </DeleteForm>
          )
        }
      </AppDialog>
    </div>
  );
}

type TabProps = {
  cycle: NamedCycle;
  /** The first cycle, which shows wherever nobody picked one. */
  main: boolean;
  open: boolean;
  canEdit: boolean;
  back?: Ref<HTMLButtonElement>;
  onOpen: () => void;
  onName: () => void;
  onMenu: (at: MenuAnchor) => void;
  onGrab: () => void;
  onDrop: () => void;
};

/** One cycle in the row. */
function CycleTab({ cycle, main, open, canEdit, back, onOpen, onName, onMenu, onGrab, onDrop }: TabProps) {
  // A swipe scrolls the row, so a finger never drags a cycle: its menu has Move left and Move right.
  const grip = useDragControls();
  // A drag ends in a click on what is under the pointer: that click opens nothing.
  const moved = useRef(false);
  const { touching, onPointerDown, ...press } = useLongPress((at) => canEdit && onMenu(at));
  return (
    <Reorder.Item
      as="button"
      value={cycle.id}
      ref={back}
      type="button"
      role="tab"
      aria-selected={open}
      aria-haspopup={open && canEdit ? "menu" : undefined}
      data-chosen={open || undefined}
      data-says={main ? t("timeline.cycles.mainSays", { cycle: cycle.name }) : cycle.name}
      dragListener={false}
      dragControls={grip}
      layout="position"
      transition={FLUID}
      dragTransition={{ bounceStiffness: 500, bounceDamping: 45 }}
      {...press}
      onPointerDown={(event) => {
        onPointerDown(event);
        moved.current = false;
        if (canEdit && event.pointerType === "mouse" && event.button === 0) grip.start(event);
      }}
      onDragStart={() => {
        moved.current = true;
        onGrab();
      }}
      onDragEnd={onDrop}
      className="cycle-tag"
      onKeyDown={(event) => {
        if (event.key !== " ") return;
        // Space does what Enter does. Motion would pick the cycle up with it, and never put it down in the file.
        event.preventDefault();
        event.currentTarget.click();
      }}
      onClick={(event) => {
        // No pointer made the click of a key, so no drag either.
        const byKey = event.detail === 0;
        if (moved.current && !byKey) return;
        if (!open) onOpen();
        // The arrow of the open cycle is a part of it: its menu stands over the whole.
        else if (canEdit && (byKey || (event.target as Element).closest("[data-more]"))) onMenu(event.currentTarget);
      }}
      onDoubleClick={() => canEdit && onName()}
      onContextMenu={(event) => {
        event.preventDefault();
        if (canEdit && !touching()) onMenu({ x: event.clientX, y: event.clientY });
      }}
    >
      <span className="truncate">{cycle.name}</span>
      <span className="text-muted-foreground tabular-nums">{t("when.seconds", { seconds: round(cycle.seconds) })}</span>
      {open && canEdit && (
        <span data-more className="-mr-2 -ml-1.5 flex h-full items-center pr-1 pl-1.5 pointer-coarse:pr-2 pointer-coarse:pl-3">
          <ChevronDown aria-hidden className="size-3 shrink-0 text-muted-foreground" />
        </span>
      )}
    </Reorder.Item>
  );
}

/** What **+** and **New cycle** open. */
const AddMenu = ({ onPicked, ...adds }: Props & { onPicked?: () => void }) => (
  <DropdownMenuContent side="top" align="start" aria-label={t("timeline.cycles.add")} className="w-auto min-w-52" onClick={onPicked}>
    <Entries entries={addRows(adds)} />
  </DropdownMenuContent>
);

/** The row at the foot of the cycle time's card while a module has one cycle: where its second one starts. `onPicked` hears that you chose one, so the card closes. */
export function NewCycleRow({ onPicked, ...adds }: Props & { onPicked: () => void }) {
  return (
    <div className="flex h-11 items-center border-t px-3">
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="quiet" size="sm" className="-ml-2" />}>
          <Plus />
          {t("timeline.cycles.add")}
          <ChevronDown aria-hidden className="size-3" />
        </DropdownMenuTrigger>
        <AddMenu {...adds} onPicked={onPicked} />
      </DropdownMenu>
    </div>
  );
}
