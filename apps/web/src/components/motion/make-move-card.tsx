"use client";

import type { DrawnBox, MotionChange, MotionFile, Up } from "@kinemate/schema";
import type { DrawnFace, PreviewHandle } from "@kinemate/viewer";
import { cn } from "cn";
import { FlipVertical2, MousePointerClick, RotateCcw, X } from "lucide-react";
import { motion as animated, useReducedMotion } from "motion/react";
import { type RefObject, useRef, useState } from "react";
import { toast } from "sonner";
import { XIcon } from "@/components/icons/x";
import { Info, Row } from "@/components/look/parts";
import { CARD_TITLE_ROW } from "@/components/model/stage-card";
import { Tool, useDoneKeys } from "@/components/model/stage-tools";
import { NumberField } from "@/components/number-field";
import { Segmented } from "@/components/segmented";
import { Tag } from "@/components/tag";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { adding, asKind, axisName, cantJoin, draftOf, idFor, madeOf, type MoveDraft, type MoveKind, namesIn, previewOf, snapped, toggled } from "./make-move";
import { KIND_ICONS } from "./proposal-view";

/** A move you make, with the box around its parts as drawn: null while none of them draws. */
type Making = { draft: MoveDraft; box: DrawnBox | null };

/**
 * Making a move by hand: `start` opens it for the part at `path`, a click on a part (`toggle`) adds
 * it or takes it away, and a picked face (`picked`) sets the way it goes, and for a turn the point it
 * turns about. Meanwhile the stage shows `preview`: the motion with the new move in it, and an arrow
 * for its way. `make` adds it to `motion`, the saved motion, through `change`, so Undo takes it back.
 */
export function useMakeMove({ view, motion, change, up, nameOf }: { view: RefObject<PreviewHandle | null>; motion: MotionFile | null; change: (changes: readonly MotionChange[]) => boolean; up: Up; nameOf: (path: string) => string }) {
  const [making, setShown] = useState<Making>();
  // The move as it is now, also within one key press: Enter in a field keeps its number, then makes
  // the move, before the page shows the number.
  const latest = useRef<Making>(undefined);
  const setMaking = (next: Making | undefined) => {
    latest.current = next;
    setShown(next);
  };
  /** `draft` as it is now, measured again when its parts changed. */
  const withParts = (draft: MoveDraft): Making => {
    const before = latest.current;
    return { draft, box: before?.draft.parts === draft.parts ? before.box : (view.current?.measure(draft.parts) ?? null) };
  };
  const draft = making?.draft;
  const box = making?.box ?? null;
  const id = draft ? idFor(draft.name, namesIn(motion)) : null;
  const preview = draft && box && id ? previewOf(motion, draft, id, box, up) : null;
  return {
    draft,
    box,
    preview,
    start: (path: string) => setMaking(withParts(draftOf(path, nameOf(path), up))),
    change: (next: MoveDraft) => setMaking(withParts(next)),
    /** Makes it another kind of move. */
    kind(kind: MoveKind) {
      const now = latest.current;
      if (now) setMaking({ ...now, draft: asKind(now.draft, kind, now.box, up) });
    },
    /** Adds the part at `path` to the move, or takes it away. A part that can't join says why. */
    toggle(path: string) {
      const now = latest.current?.draft;
      if (!now) return;
      const why = now.parts.includes(path) ? null : cantJoin(path, now.parts, motion, nameOf);
      if (why) toast.error(why);
      else setMaking(withParts({ ...now, parts: toggled(now.parts, path) }));
    },
    /** A face picked for the way it goes: square to the face, and for a turn through the face's middle. */
    picked(face: DrawnFace) {
      const now = latest.current?.draft;
      if (now) setMaking(withParts({ ...now, axis: snapped(face.normal), ...(now.kind === "turn" && { pivot: face.middle }) }));
    },
    make() {
      const now = latest.current;
      if (!now?.box || now.draft.parts.length === 0) return;
      const made = madeOf(now.draft, idFor(now.draft.name, namesIn(motion)), now.box, up);
      if (change([adding(motion, made)])) setMaking(undefined);
    },
    cancel: () => setMaking(undefined),
  };
}

/** The axes a move can go along, and, only while it is one, a slanted way from a picked face. */
const AXES = [
  { value: "X", label: "X" },
  { value: "Y", label: "Y" },
  { value: "Z", label: "Z" },
] as const;
const SLANTED = [...AXES, { value: "face", label: "Face" }] as const;
const KINDS = [
  { value: "slide", label: "Slide" },
  { value: "turn", label: "Turn" },
  { value: "belt", label: "Belt" },
] as const;

/** Every control in the card is this wide and ends at the same edge. */
const CONTROL = "flex w-44 shrink-0 items-center gap-1";

/** How the card comes and goes, as the step's card does. */
const CARD_GLIDE = { duration: 0.3, ease: [0.23, 1, 0.32, 1] as const };

type Props = {
  draft: MoveDraft;
  /** Whether its parts draw, so it can be made. */
  measured: boolean;
  nameOf: (path: string) => string;
  onChange: (draft: MoveDraft) => void;
  /** Makes it another kind of move. */
  onKind: (kind: MoveKind) => void;
  /** Starts picking a face for the way it goes. */
  onPick: () => void;
  onRemove: (path: string) => void;
  onMake: () => void;
  onCancel: () => void;
};

/**
 * The card on the stage's right while you make a move: its name, a slide, a turn or a belt, the way
 * it goes, along an axis or square to a face you pick, then how far a slide or turn goes and where
 * the drawing shows it, or a belt's speed, and its parts. A turn goes about the middle of its parts,
 * or about the middle of the face you picked, such as the end of its pin. Enter makes it and Escape
 * cancels it, unless a menu is open or a field has the keys.
 */
export function MakeMoveCard({ draft, measured, nameOf, onChange, onKind, onPick, onRemove, onMake, onCancel }: Props) {
  const keys = useDoneKeys<HTMLElement>(onMake, onCancel);
  const still = useReducedMotion();
  const away = { opacity: 0, x: still ? 0 : 16 };
  const named = axisName(draft.axis);
  const unit = draft.kind === "turn" ? "°" : "mm";
  const set = (next: Partial<MoveDraft>) => onChange({ ...draft, ...next });
  const Icon = KIND_ICONS[draft.kind];
  const ready = measured && draft.parts.length > 0;
  return (
    <animated.section
      {...keys}
      aria-label="New move"
      initial={away}
      animate={{ opacity: 1, x: 0 }}
      exit={away}
      transition={still ? { duration: 0 } : CARD_GLIDE}
      className="menu pointer-events-auto flex max-h-full w-80 max-w-full flex-col overflow-hidden p-0 text-[13px]"
    >
      <div className={CARD_TITLE_ROW}>
        <Icon aria-hidden size={15} className="shrink-0 text-muted-foreground" />
        <h2 className="text-sm font-semibold">New move</h2>
        <Info label="a new move">Click parts in 3D or in the list to add them or take them away. Then give it steps on the timeline.</Info>
        <Button variant="quiet" size="icon-sm" aria-label="Cancel the new move" onClick={onCancel} className="ml-auto">
          <XIcon size={16} />
        </Button>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col px-3 pb-2">
          <Row label="Name">
            <Input aria-label="Name of the move" value={draft.name} maxLength={80} onChange={(event) => set({ name: event.target.value })} className="h-7 w-44 shrink-0" />
          </Row>
          <Row label="Kind">
            <Segmented size="sm" label="Kind" value={draft.kind} onChange={onKind} className="flex w-44 shrink-0 *:flex-1 *:px-1" choices={KINDS} />
          </Row>
          <Row label={draft.kind === "turn" ? "Turns about" : "Way"} info={draft.kind === "turn" ? "The axis it turns about, along X, Y or Z, or square to a face you pick." : "The way it goes, along X, Y or Z, or straight out of a face you pick."}>
            <div className={CONTROL}>
              {/* The way along the axis: plus or minus. A slanted way has none. */}
              <span aria-label={named ? `${named.startsWith("+") ? "Plus" : "Minus"} way` : undefined} className="w-3 shrink-0 text-center text-muted-foreground">
                {named?.slice(0, 1)}
              </span>
              <Segmented
                size="sm"
                label={draft.kind === "turn" ? "Axis it turns about" : "Axis it goes along"}
                value={(named?.slice(1) as "X" | "Y" | "Z" | undefined) ?? "face"}
                onChange={(axis) => axis !== "face" && set({ axis: [axis === "X" ? 1 : 0, axis === "Y" ? 1 : 0, axis === "Z" ? 1 : 0] })}
                className="flex min-w-0 flex-1 *:flex-1 *:px-1"
                choices={named ? AXES : SLANTED}
              />
              <Tool label="Flip the way" render={<Button variant="quiet" size="icon-sm" onClick={() => set({ axis: draft.axis.map((part) => 0 - part) as MoveDraft["axis"] })} />}>
                <FlipVertical2 size={16} />
              </Tool>
              <Tool label="Pick a face" render={<Button variant="quiet" size="icon-sm" onClick={onPick} className="-mr-1.5" />}>
                <MousePointerClick size={16} />
              </Tool>
            </div>
          </Row>
          {draft.kind === "turn" && (
            <Row label="Pivot" info="The point it turns about. Pick the face at the end of its pin or shaft: the pivot goes to that face's middle.">
              <span className={cn(CONTROL, "justify-end text-xs font-normal text-muted-foreground tabular-nums")}>
                {draft.pivot ? `${draft.pivot.map((part) => Math.round(part)).join(", ")} mm` : "Middle of its parts"}
                {draft.pivot && (
                  <Tool label="Back to the middle of its parts" render={<Button variant="quiet" size="icon-sm" onClick={() => set({ pivot: null })} className="-mr-1.5" />}>
                    <RotateCcw size={14} />
                  </Tool>
                )}
              </span>
            </Row>
          )}
          {draft.kind === "belt" ? (
            <Row label="Speed" info="How fast it carries. At 0, each thing takes the whole run to reach its station.">
              <NumberField label="Speed" value={draft.speed} unit="mm/s" onCommit={(speed) => set({ speed })} className="w-44" />
            </Row>
          ) : (
            <>
              <Row label={draft.kind === "turn" ? "Angle" : "Stroke"} info={draft.kind === "turn" ? "How far it turns, end to end." : "How far it goes, end to end."}>
                <NumberField label={draft.kind === "turn" ? "Angle" : "Stroke"} value={draft.travel} unit={unit} least={1} onCommit={(travel) => set({ travel, drawnAt: Math.min(draft.drawnAt, travel) })} className="w-44" />
              </Row>
              <Row label="Drawn at" info="Where the drawing shows it, from 0 at one end to its whole stroke at the other.">
                <NumberField label="Drawn at" value={draft.drawnAt} unit={unit} most={draft.travel} onCommit={(drawnAt) => set({ drawnAt })} className="w-44" />
              </Row>
            </>
          )}
          <p className="flex h-8 items-center gap-1.5 font-medium">
            Parts
            <Tag>{draft.parts.length}</Tag>
          </p>
          <ul aria-label="Parts of the move" className="pane flex flex-col py-0.5 pr-0.5 pl-2.5 text-xs">
            {draft.parts.map((path) => (
              <li key={path} title={path} className="flex h-7 items-center gap-2">
                <span className="min-w-0 flex-1 truncate">{nameOf(path)}</span>
                <Button variant="quiet" size="icon-sm" aria-label={`Take ${nameOf(path)} out`} onClick={() => onRemove(path)}>
                  <X size={14} />
                </Button>
              </li>
            ))}
            {draft.parts.length === 0 && <li className="flex h-7 items-center text-muted-foreground">Click a part to add it.</li>}
          </ul>
        </div>
      </ScrollArea>
      <div className="flex shrink-0 items-center justify-end gap-1.5 border-t p-1.5">
        <Tool label="Cancel" keys={["Esc", "Escape"]} render={<Button variant="raised" size="sm" onClick={onCancel} />}>
          Cancel
        </Tool>
        <Tool label="Make the move" keys={["↵", "Enter"]} render={<Button size="sm" disabled={!ready} onClick={onMake} />}>
          Make move
        </Tool>
      </div>
    </animated.section>
  );
}
